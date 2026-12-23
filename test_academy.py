"""Opening, import and practice regressions. Training history stays in a temporary DB."""
import testenv, unittest, json, tempfile, time, hashlib, base64, gc
from pathlib import Path
from types import SimpleNamespace
from urllib.parse import urlsplit, parse_qs
from unittest.mock import patch
import chess
from fastapi import HTTPException
import academy as a, library, engine, lichess_link as ll, server

class Academy(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.db=patch.object(engine,'DB',Path(self.tmp.name)/'training.sqlite')
        self.db.start()
        engine.init()
        a.init()
        self.c=a.COURSES['modern']
        self.empty=a.Personal({},{})

    def tearDown(self):
        self.db.stop()
        gc.collect()
        self.tmp.cleanup()

    def test_courses_and_export(self):
        courses=[c for c in a.COURSES.values() if c['source']=='Tempo']
        self.assertEqual(len(courses),9)
        self.assertEqual(sum(len(c['lines']) for c in courses),40)
        for c in courses:
            res=a.book_detail(c,self.empty,{})
            data=a.export_book(c['id']).body.decode()
            parsed,n=a.parse_pgn(data,c['side'],'test')
            self.assertEqual(n,0)
            for l,r in zip(c['lines'],parsed[0]['lines'],strict=True):
                self.assertEqual(l['moves'],r['moves'])
                self.assertEqual(l['why'],r['why'])
                self.assertEqual(l['title'],r['title'])
                self.assertTrue(a.resolve(c,l['moves']).is_valid())
            self.assertGreater(res['decisions'],0)

    def test_annotated_study(self):
        pgn='[Event "Test"]\n\n{Plan} 1.e4 {Centre [%clk 4:55]} (1.d4 {Alternative}) e5 *\n\n[Event "Second"]\n\n1.c4 e5 *'
        with patch.dict(a.COURSES):
            result=a.import_book(dict(pgn=pgn,side='w'))
            c=a.COURSES[result['id']]
            self.assertEqual(result['lines'],3)
            self.assertEqual(c['lines'][0]['notes'],{'0':'Plan','1':'Centre'})
            self.assertEqual(c['lines'][1]['notes']['1'],'Alternative')
            title=a.export_book(result['id']).body.decode()
            self.assertIn('{ Centre }',title)
            self.assertIn('{ Alternative }',title)
        with self.assertRaises(HTTPException):ll.study_pgn('https://example.org/study/abcdefgh')
        with self.assertRaises(HTTPException):a.parse_pgn('','b','test')

    def test_diagram_and_archive(self):
        b=chess.Board()
        b.push_san('e4')
        fen=b.fen()
        pgn=f'[Event "Diagram"]\n[SetUp "1"]\n[FEN "{fen}"]\n\n1...g6 2.d4 Bg7 *'
        c=a.parse_pgn(pgn,'b','PGN')[0][0]
        game=dict(kind='rapid',id='A',side='b',ts=1,w='Test',result='*',
            moves=[dict(fen=chess.STARTING_FEN,uci='e2e4',san='e4'),dict(fen=fen,uci='g7g6',san='g6')])
        p=a.Personal({'A':game},{'A':[dict(i=1,loss=11)]})
        with patch.dict(a.COURSES,{c['id']:c}):
            spot=a.book_detail(c,p,{})['spots'][0]
            self.assertEqual(spot['moves'],[])
            self.assertEqual(a.resolve(c,spot['moves']).fen(),fen)

    def test_repertoire_and_position_transfer(self):
        line=self.c['lines'][0]['moves']
        b=chess.Board()
        g=dict(side='b',w='Opponent',id='X',moves=[])
        for u in line:
            g['moves'].append(dict(fen=b.fen(),uci=u))
            b.push_uci(u)
        g['final']=b.fen()
        for i in (4,5):
            context=a.from_game(g,i)
            self.assertEqual(context['course'],'modern')
            self.assertEqual(context['moves'],line[:5])
        with patch.dict(a.COURSES):
            saved=a.save_line(self.c,dict(moves=line,name='Centre',why='Strike at e5.'))
            a.save_line(self.c,dict(moves=line,name='Updated',why='Target e5.'))
            a.init()
            self.assertEqual(saved['course'],'my-b')
            self.assertEqual(len(a.COURSES['my-b']['lines']),1)
            self.assertIn('Target e5.',a.export_book('my-b').body.decode())
            self.assertTrue(a.edges('my-b'))
        a.edges.cache_clear()

    def test_grading_and_pins(self):
        moves=self.c['lines'][0]['moves'][:5]
        pos=a.resolve(self.c,moves)
        k=library.key(pos.fen())
        ev={k:dict(budget=engine.OPEN,cp=15,pv=['d7d6'],san=['d6'],alt=dict(cp=22,pv=['c7c5']))}
        svc=SimpleNamespace(ev=ev,examine=lambda *args,**kwargs:dict(cp=160))
        def test(**kwargs):return a.challenge(svc,self.c,dict(moves=moves,record=False,**kwargs),self.empty)
        self.assertTrue(test(move='c7c5')['correct'])
        self.assertFalse(test(move='c7c5',line=0)['correct'])
        self.assertTrue(test(move='c7c5',line=1)['correct'])
        a.save_pick(self.c,dict(moves=moves,move='e7e6'))
        self.assertEqual(test(hintOnly=True)['square'],'d7')
        self.assertFalse(test(move='e7e6')['correct'])
        self.assertEqual(a.menu(self.empty,ev)['total'],0)
        for mode in ('adaptive','strong','rapid','history'):
            reply=a.opponent(svc,self.empty,self.c,dict(moves=self.c['root'],mode=mode))
            self.assertTrue(a.resolve(self.c,self.c['root']+[reply['move']]).is_valid())

    def test_due_only_advances_once(self):
        add=lambda ok:a.scheduled('opening','fen',ok,'d7d6',{'course':'modern'},'Modern')
        now=time.time()
        first=add(True)
        self.assertEqual(first,add(True))
        self.assertEqual(first['level'],1)
        with patch.object(time,'time',return_value=now+90000):
            self.assertEqual(add(True)['level'],2)
            self.assertAlmostEqual(add(False)['due'],now+90600)
            self.assertEqual(add(True)['level'],0)
        with patch.object(time,'time',return_value=now+91000):
            self.assertEqual(len(a.menu(self.empty,{})['due']),1)

    def test_puzzle_replies_scheduling(self):
        deck=a.tactic_set(self.empty,{},'fork')
        self.assertEqual(len(set(deck['ids'])),10)
        pid=next(row[0] for row in a.tasks().values() if len(row[2])>=4)
        moves=a.tasks()[pid][2]
        self.assertEqual(a.tactic(dict(id=pid,hint=True))['square'],moves[1][:2])
        for step,u in enumerate(moves[1::2]):
            result=a.tactic(dict(id=pid,step=step,move=u))
            self.assertTrue(result['correct'])
            if result['solved']:break
            self.assertEqual(a.tactic(dict(id=pid,step=step+1))['fen'],result['fen'])
        self.assertTrue(result['solved'])
        self.assertEqual(result['memory']['level'],1)
        self.assertFalse(a.tactic(dict(id=pid,move=''))['correct'])
        with patch.object(time,'time',return_value=time.time()+700):
            self.assertEqual(a.tactic_set(self.empty,{},'due')['ids'],[pid])

    def test_live_auth_and_cache(self):
        with patch.dict(ll.session,{},clear=True):
            with self.assertRaises(HTTPException):ll.live(chess.Board(),'rapid')
            url=ll.login(server.PORT)['url']
            qs=parse_qs(urlsplit(url).query)
            verifier=ll.session['pkce'][0]
            digest=base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip('=')
            self.assertEqual(qs['code_challenge'][0],digest)
            with self.assertRaises(HTTPException):ll.callback('wrong','code')
            token=SimpleNamespace(status_code=200,json=lambda:dict(access_token='mock'))
            data=SimpleNamespace(status_code=200,json=lambda:dict(moves=[dict(uci='e2e4',white=1,draws=2,black=3)]))
            with patch.object(ll,'call',side_effect=[token,data]) as call:
                ll.callback(qs['state'][0],'code')
                self.assertEqual(ll.live(chess.Board(),'rapid')['data']['e2e4'],[1,2,3])
                self.assertTrue(ll.live(chess.Board(),'rapid')['cached'])
                self.assertEqual(call.call_count,2)

    def test_lichess_castling(self):
        b=chess.Board()
        for u in 'e4 g6 Nf3 Bg7 Nc3 e6 d4 Ne7 e5'.split():b.push_san(u)
        self.assertEqual(ll.standard_moves(b,{'e8h8':[1,2,3]}),{'e8g8':[1,2,3]})
        self.assertEqual(ll.standard_moves(b,{'e8g8':[1,2,3]}),{'e8g8':[1,2,3]})

if __name__=='__main__':unittest.main()
