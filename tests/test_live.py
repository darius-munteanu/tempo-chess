"""Live pickup, playing in Tempo, position chat and Lichess study search. No network traffic."""
import testenv
import json, tempfile, threading, time, unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch
from fastapi import HTTPException
import library, lichess_link, live, server, sync

def page(**game):
    base=dict(id=42,uuid='u-42',type='chess',isLiveGame=True,isFinished=True,isRated=True,endTime=1798029330,
        moveList='mC0Kgv5Q',moveTimestamps='5999,5983,5998,5965',
        pgnHeaders=dict(White='ExamplePlayer',Black='someone',Result='1-0',TimeControl='600',WhiteElo=900,BlackElo=898,Termination='ExamplePlayer won by resignation'))
    base.update(game)
    return dict(game=base)

class Live(unittest.TestCase):
    def test_record_reads_like_an_archive_game(self):
        row=live.record(page())
        g=library.decode(row)
        self.assertEqual([m['san'] for m in g['moves']],['e4','e5','Nf3','Nc6'])
        self.assertEqual([m['clock'] for m in g['moves']],[599.9,598.3,599.8,596.5])
        self.assertEqual((g['id'],g['side'],g['result'],g['kind'],g['wr'],g['tc']),('42','w','1-0','rapid',900,'600'))

    def test_promotion(self):
        # a7a8=Q, and d2xc1=N by Black
        self.assertEqual([m.uci() for m in live.decode_moves('W~l(')],['a7a8q','d2c1n'])

    def test_unfinished_and_unsuitable_games_are_refused(self):
        self.assertIsNone(live.record(page(isFinished=False)))
        self.assertIsNone(live.record(page(type='crazyhouse')))
        other=page();other['game']['pgnHeaders'].update(White='a',Black='b')
        self.assertIsNone(live.record(other))
        star=page();star['game']['pgnHeaders']['Result']='*'
        self.assertIsNone(live.record(star))

    def source(self,replies):
        p=live.Pickup();p.calls=[]
        def get(url,**params):
            p.calls.append(url)
            if url.startswith(live.PRESENCE):return dict(onlineStatus='onlive')
            if url==live.ARCHIVE:return dict(data=[dict(id=42,isLive=True),dict(id=7,isLive=True)])
            return replies.pop(0)
        p.get=get
        return p

    def test_waits_for_the_end_then_returns_once(self):
        p=self.source([page(isFinished=False),page()])
        self.assertEqual(p.check({'7'}),[])
        self.assertTrue(p.online)
        self.assertEqual([r['url'][-2:] for r in p.check({'7'})],['42'])
        self.assertEqual(p.check({'7','42'}),[])
        self.assertEqual(sum(u.startswith(live.PRESENCE) for u in p.calls),1)

    def test_variant_is_only_fetched_once(self):
        p=self.source([page(type='crazyhouse')])
        self.assertEqual(p.check({'7'}),[]);self.assertEqual(p.check({'7'}),[])

    def test_block_page_is_a_refusal(self):
        for r in (Mock(status_code=403),Mock(status_code=200,json=Mock(side_effect=ValueError()))):
            p=live.Pickup();p.http=Mock();p.http.get.return_value=r
            with self.assertRaises(live.Refused):p.check(set())

    def test_store_never_replaces_the_official_record(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(sync,'HISTORY',Path(tmp)):
            row=live.record(page())
            self.assertEqual(live.store([row]),1)
            self.assertEqual(live.store([row]),0)
            path=Path(tmp)/'2026-12.json'
            official=dict(row,accuracies=dict(white=90))
            # The regular sync upgrades the live record in place.
            self.assertEqual(sync.merge(path,json.loads(path.read_text()),[official]),(0,True))
            self.assertEqual(live.store([row]),0)
            self.assertIn('accuracies',json.loads(path.read_text())[0])

    def test_refusal_pauses_the_loop(self):
        waits=[]
        stop=SimpleNamespace(is_set=lambda:len(waits)>2,wait=waits.append)
        with patch.multiple(server,stop=stop,status={},pick_up=Mock(side_effect=live.Refused(403))):
            server.live_loop()
            self.assertEqual(server.status['live'],'paused')
        self.assertEqual(waits,[60,120,180])

class Unpublished(unittest.TestCase):
    def test_a_missing_page_is_not_a_refusal(self):
        p=live.Pickup()
        reply=Mock(status_code=404);p.http=Mock(get=Mock(return_value=reply))
        self.assertEqual(p.check(set(),True,'190000000002'),[])
        self.assertEqual(p.unfinished,'190000000002')
        reply.status_code=429
        with self.assertRaises(live.Refused):p.check(set(),True,'190000000002')
    def test_a_wrong_address_is_dropped(self):
        p=live.Pickup();p.http=Mock(get=Mock(return_value=Mock(status_code=404)))
        with patch.object(live.time,'monotonic',Mock(side_effect=[0,0])):p.check(set(),True,'1900')
        with patch.object(live.time,'monotonic',Mock(return_value=4000)):p.check(set(),True,'1900')
        self.assertIn('1900',p.ignored)

class InProgress(unittest.TestCase):
    def setUp(self):
        self.clock=1000.0
        for p in (patch.object(server.time,'monotonic',lambda:self.clock),patch.dict(server.playing,dict(gid='',path='',seen=-1e9,checked=-1e9,mine=False)),
                  patch.object(server,'games',{}),patch.object(server,'watch',None)):
            p.start();self.addCleanup(p.stop)
    def test_leaving_the_tab_keeps_the_coach_locked(self):
        source=SimpleNamespace(unfinished='99999',check=Mock(return_value=[]))
        server.play(dict(gid='99999',path='/game/99999'))
        server.pick_up(source)
        self.assertEqual(server.state()['game_url'],'https://www.chess.com/game/99999')
        self.clock+=300  # Well after the last report from the tab.
        server.pick_up(source)
        self.assertEqual(source.check.call_args.args[2],'99999')
        server.play(dict(gid='',path='/home'))
        self.assertTrue(server.game_on())
        with self.assertRaises(HTTPException) as e:server.talk(dict(fen='x',question='help'))
        self.assertEqual(e.exception.status_code,423)
        source.unfinished=''
        server.pick_up(source)
        self.assertFalse(server.game_on())
        self.assertEqual(server.state()['game_url'],'')
    def test_address_is_checked(self):
        server.play(dict(gid='99999',path='//evil.example/game/99999'))
        self.assertEqual(server.playing['path'],'/game/live/99999')

class OwnWindow(unittest.TestCase):
    def test_edge_gets_the_button_and_a_separate_profile(self):
        args=server.window.arguments('http://127.0.0.1:8771')
        self.assertIn('--load-extension='+str(server.window.EXTENSION),args)
        self.assertTrue(any(a.startswith('--user-data-dir=') and str(server.DATA) in a for a in args))
        self.assertTrue((server.window.EXTENSION/'manifest.json').exists())
    def test_an_older_copy_is_replaced_and_a_loading_page_shown(self):
        import boot,http.server,threading,urllib.request,urllib.error
        asked=[]
        class Old(http.server.BaseHTTPRequestHandler):
            def answer(self):
                asked.append((self.command,self.path,self.headers['X-Tempo']))
                body={'/api/ping':b'"tempo"','/api/status':b'{"build":"old"}'}.get(self.path,b'true')
                self.send_response(200);self.end_headers();self.wfile.write(body)
                if self.path=='/api/stop':threading.Thread(target=lambda:(old.shutdown(),old.server_close())).start()
            do_GET=do_POST=answer
            def log_message(self,*a):pass
        old=http.server.HTTPServer(('127.0.0.1',0),Old)
        threading.Thread(target=old.serve_forever,daemon=True).start()
        with patch.object(boot,'PORT',old.server_port):
            sock,splash,opener=boot.begin([])
            try:
                self.assertIn(('POST','/api/stop','local'),asked)
                self.assertIsNone(opener)
                url='http://127.0.0.1:'+str(old.server_port)
                self.assertIn(b'Setting up the board',urllib.request.urlopen(url+'/?window=1').read())
                with self.assertRaises(urllib.error.HTTPError) as e:urllib.request.urlopen(url+'/api/ping')
                self.assertEqual(e.exception.code,503)
                with self.assertRaises(SystemExit):boot.begin([])  # A second click while starting.
            finally:splash.stop();sock.close()
class OpenPosition(unittest.TestCase):
    def test_breaks_are_real_pawn_breaks(self):
        import chess,chat
        b=chess.Board('rnbqkbnr/ppp2ppp/4p3/3pP3/3P4/8/PPP2PPP/RNBQKBNR b KQkq - 0 3')
        names=[text.split()[0] for _,text in chat.breaks(b,chess.BLACK)[1]]
        self.assertIn('c5',names);self.assertIn('f6',names);self.assertNotIn('a6',names)
        self.assertIn('c4',[text.split()[0] for _,text in chat.breaks(b,chess.WHITE)[1]])
        rook=chess.Board('r4rk1/pp3ppp/2n5/8/8/2N5/PP3PPP/R4RK1 w - - 0 1')
        self.assertIn('open d-file',chat.why(rook,rook.parse_san('Rad1')))
        self.assertTrue(chat.OPENS.search('How do I open this position?'))
        self.assertFalse(chat.OPENS.search('Is the open file good?'))

class ClosingTheWindow(unittest.TestCase):
    def run_loop(self,states):
        states=iter(states);stopped=Mock()
        waits=Mock(side_effect=lambda _:stopped.called or waits.call_count>40)
        with patch.object(server,'stop',SimpleNamespace(wait=waits)),patch.object(server,'shutdown',stopped),patch.object(server,'hold',[0.0]),patch.object(server.window,'is_open',lambda:next(states,False)):
            server.window_loop()
        return stopped.called
    def test_server_stops_after_the_window_closes(self):
        self.assertTrue(self.run_loop([False,True,True]))
    def test_server_stays_without_a_window(self):
        self.assertFalse(self.run_loop([False]*50))
    def test_a_quick_reopen_keeps_it(self):
        self.assertFalse(self.run_loop([True,False,False]+[True]*50))

class Search(unittest.TestCase):
    def test_needs_login(self):
        with patch.dict(lichess_link.session,{},clear=True),patch.object(lichess_link,'call') as call:
            with self.assertRaises(HTTPException) as e:lichess_link.search_studies('modern')
            self.assertEqual(e.exception.status_code,401)
            call.assert_not_called()
    def test_results(self):
        found=[dict(id='abcdefgh',name='Modern',likes=5,owner=dict(name='x'),updatedAt=2000,visibility='public'),dict(id='hidden00',name='h',visibility='private')]
        reply=SimpleNamespace(status_code=200,json=lambda:dict(paginator=dict(currentPageResults=found)))
        with patch.dict(lichess_link.session,dict(access='t'),clear=True),patch.object(lichess_link,'call',return_value=reply):
            self.assertEqual(lichess_link.search_studies(' modern  '),[dict(id='abcdefgh',name='Modern',likes=5,owner='x',updated=2)])

    def test_matching_titles_come_first(self):
        found=[dict(id=n,name=n) for n in ('Caro-Kann','The Modern Defence','Modern Defense')]
        reply=SimpleNamespace(status_code=200,json=lambda:dict(paginator=dict(currentPageResults=found)))
        with patch.dict(lichess_link.session,dict(access='t'),clear=True),patch.object(lichess_link,'call',return_value=reply):
            names=[s['name'] for s in lichess_link.search_studies('modern defense')]
        self.assertEqual(names,['The Modern Defence','Modern Defense','Caro-Kann'])

class Public(unittest.TestCase):
    def test_extension_matches_the_server(self):
        import base64,hashlib
        m=json.loads((server.window.EXTENSION/'manifest.json').read_text('utf8'))
        digest=hashlib.sha256(base64.b64decode(m['key'])).hexdigest()[:32]
        self.assertEqual(server.EXTENSION,'chrome-extension://'+''.join(chr(97+int(c,16)) for c in digest))
        for f in server.window.EXTENSION.glob('*.js*'):
            for port in __import__('re').findall(r'127\.0\.0\.1:(\d+)',f.read_text('utf8')):self.assertEqual(int(port),server.PORT,f.name)
    def test_shortcuts_share_the_window_icon(self):
        iss=(server.ROOT/'installer'/'tempo.iss').read_text('utf8')
        self.assertEqual(iss.count('AppUserModelID: "'+server.window.APP_ID+'"'),2)
    FEN='r3kbnr/pbp1q2p/1p3pp1/3N4/3P4/1P2PB2/PBP3PP/R2Q1RK1 b kq - 0 12'
    BEFORE='r3kbnr/pbp1q2p/1p3pp1/3p4/3P4/1PN1PB2/PBP3PP/R2Q1RK1 w kq - 0 12'
    def ask(self,question,side='w',fen=FEN,before=BEFORE):
        server.engine.init()
        with patch.object(server.chat.coach,'write',side_effect=RuntimeError()):
            return server.chat.answer(server,fen,question,(),side,before)['message']
    def test_coach_answers_the_move_that_was_asked(self):
        self.assertTrue(self.ask('what if iplay nf3').startswith("Your own bishop is on f3"))
        text=self.ask('why cant the queen just take the pawn on e3')
        self.assertIn("You play Nxe3 and win Black's queen for a pawn.",text)
        self.assertTrue(self.ask('what if I play Nb5').startswith('Instead of Nxd5: Nb5 is'))
        self.assertIn("stops it",self.ask('what if i take the queen'))
    def test_coach_knows_whose_threat_it_is(self):
        self.assertIn("You're the one with the big threat",self.ask('What is my opponent threatening?'))
        self.assertTrue(self.ask('What is my opponent threatening?','b').startswith('White is threatening Nxe7'))
    def test_coach_says_no_when_nothing_can_take(self):
        fen='rn1qkb1r/ppp2ppp/5n2/4p3/2B1P3/1Q6/PPP2PPP/RNB1K2R b KQkq - 1 7'
        self.assertEqual(self.ask('can he take my queen',fen=fen,before=''),"No, Black can't take your queen right now.")
        self.assertEqual(self.ask('can his knight capture my queen?',fen=fen,before=''),"No, Black's knight can't take your queen right now.")
        self.assertTrue(self.ask('can he take my queen','b',before='').startswith('Yes, Nxe7'))
    def test_coach_reads_plain_english(self):
        import chess,chat
        b=chess.Board(self.FEN)
        san=lambda q:[b.san(m) for m in chat.named(b,q)]
        self.assertEqual(san('can the bishop capture the knight'),['Bxd5'])
        self.assertEqual(san('take on d5 with the bishop'),['Bxd5'])
        self.assertEqual(san('move my queen to d6'),['Qd6'])
        self.assertEqual(san('grab it with the bishop?'),['Bxd5'])
        self.assertEqual(san('is the pawn on e3 weak'),[])
    def test_model_only_sorts_the_question(self):
        import chess,chat
        b=chess.Board(self.FEN)
        for reply,want in (('threat',('threat','')),('move Bxd5',('move','Bxd5')),('The knight is strong',(None,None))):
            with patch.object(chat.coach,'write',return_value=reply):self.assertEqual(chat.ask_model('hm',b),want)
    def test_equal_attack_is_a_trade_offer(self):
        import chess,chat
        b=chess.Board('5k2/p3rpqp/3Q2p1/8/8/1PN1P3/P1PP1PPP/5RK1 b - - 2 19')
        self.assertEqual(chat.why(b,b.parse_san('Qe5')),'Qe5 offers a trade of queens.')
        self.assertIn('swapping pieces helps you',chat.trades(b,900,chat.Voice(True),False)[0])
    def test_threats_come_before_plans(self):
        import chess
        server.engine.init()
        b=chess.Board()
        for m in 'e4 e5 Qh5 Nc6 Bc4'.split():b.push_san(m)
        with patch.object(server.chat.coach,'write',side_effect=RuntimeError()):
            text=server.chat.answer(server,b.fen(),'What should I do?',(),'b')['message']
        self.assertTrue(text.startswith('Watch out for Qxf7#, which is checkmate. Play '),text)
    def test_login_passes_the_name_once_and_only_when_asked(self):
        server.login.update(until=0.0,user='')
        self.assertEqual(server.play({'user':'someone'})['login'],'')
        self.assertEqual(server.finish_login(),'')
        server.begin_login()
        self.assertEqual(server.play({'user':'not a name!'})['login'],'wait')
        with patch.dict(server.playing,gid='123456'):
            self.assertEqual(server.play({'signIn':True}),{'login':'wait'})
            self.assertEqual(server.playing['gid'],'123456')  # Asking about the login leaves the open game alone.
        self.assertEqual(server.play({'user':'Some_One'}),{'login':'done'})
        self.assertEqual([server.finish_login(),server.finish_login()],['Some_One',''])
    def test_finished_game_goes_ahead_of_the_archive(self):
        import engine,library
        server.engine.init()
        g=library.decode(testenv.record('1. a4 h5 2. a5 h4 3. a6 h3 1-0',n=77))
        archive=library.decode(testenv.record('1. h4 a5 2. h5 a4 3. h6 a3 1-0',n=78))
        seen=[]
        def search(sf,fen,budget,**_):
            seen.append((fen,budget,server.waiting.count));time.sleep(.01)
            return dict(cp=0,pv=[],san=[],depth=1,budget=budget)
        own={m['fen'] for m in g['moves'][1:]}
        with patch.multiple(server,games={g['id']:g},grades={},ev={}),patch.object(engine,'search',search),patch.object(engine,'start',lambda *a,**k:Mock()),patch.object(server.study,'grade_game',lambda g,ev:[]):
            with server.waiting:
                scan=threading.Thread(target=lambda:engine.index({archive['id']:archive},lambda s:None,workers=1,quick=True,pause=server.step_aside))
                scan.start();time.sleep(.2)
                self.assertEqual(seen,[])  # The archive waits.
                self.assertTrue(server.review_now(g['id'],engine.BASE))
                self.assertTrue(own<={f for f,_,_ in seen})
                self.assertEqual(server.grades[g['id']],[])
            scan.join(10);self.assertFalse(scan.is_alive())
            self.assertGreater(len(seen),len(own)+5)  # Then it carries on.
            server.first_pass.append('newer')
            try:self.assertFalse(server.review_now(g['id'],engine.OPEN))  # A newer game interrupts the closer look.
            finally:server.first_pass.clear()
        self.assertEqual(server.waiting.count,0)
    def test_archive_keeps_one_worker_during_a_game(self):
        with patch.object(server,'game_on',return_value=True):self.assertEqual([server.step_aside(n) for n in range(3)],[False,True,True])
        self.assertFalse(server.step_aside(2))
    def test_latest_request_goes_first(self):
        server.first_pass.clear()
        for gid in ('a','b','a'):server.hurry(gid)
        try:self.assertEqual(server.first_pass,['a','b'])
        finally:server.first_pass.clear()
    def test_new_scores_are_reported(self):
        with server.engine.connect() as db:pass
        server.engine.init()
        k='test w - -'
        with server.engine.connect() as db:server.engine.save(db,[(k,dict(cp=1,budget=5))])
        self.assertTrue(server.load_scores());self.assertFalse(server.load_scores())

if __name__=='__main__':unittest.main()
