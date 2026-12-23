"""Regression tests for grading, imported games, position grouping and spaced retries."""
import testenv, unittest, tempfile, time
from unittest.mock import patch
from pathlib import Path
import chess
import engine, library, study, server, coach, sync

class StudyTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # Invented games. The second reaches the same position through another move order.
        lines=['1. e4 g6 2. d4 Bg7 3. e5 e6 4. Nf3 Ne7 5. Bd3 b6 6. Be4 d5 7. exd6 Qxd6 8. Bxa8 1-0',
               '1. e4 g6 2. e5 Bg7 3. d4 d6 4. exd6 Qxd6 1/2-1/2']
        gs=[library.decode(testenv.record(x,white='opponent'+str(n),black=testenv.USER,n=n)) for n,x in enumerate(lines,1)]
        cls.gs={g['id']:g for g in gs}
        cls.g=gs[0]
        cls.ev={}
        sf=engine.start(1)
        try:
            for g in gs:
                for fen in [m['fen'] for m in g['moves']]+[g['final']]:
                    k=library.key(fen)
                    if k not in cls.ev:cls.ev[k]=engine.search(sf,fen,engine.BASE)
        finally:sf.quit()

    def test_transpositions(self):
        self.assertEqual(library.key(self.g['moves'][5]['fen']),library.key(self.gs['2']['moves'][5]['fen']))
        groups=study.recurring(self.g,self.gs.values(),self.ev)[5]
        self.assertEqual({g['opp'] for g in groups},{'opponent1','opponent2'})

    def test_accuracy(self):
        g=study.report(self.g,self.ev)
        self.assertEqual(g['ready'],g['count'])
        for r in g['moves']:
            self.assertTrue(0<=r['acc']<=100)
            b=chess.Board(r['fen'])
            for mv in r['engine']['pv']:b.push_uci(mv)

    def test_coach_without_and_with_model(self):
        r=study.report(self.g,self.ev)['moves'][5]
        self.assertFalse(coach.available())
        text,fallback=coach.discuss(self.g,r,[],'Why?',[])
        self.assertTrue(fallback)
        self.assertIn('3...',text)
        with patch.object(coach,'generate',return_value='{"first":"history","second":"reason","third":"line"}'):
            _,fallback=coach.discuss(self.g,r,study.recurring(self.g,self.gs.values(),self.ev)[5],'Why?',[])
            self.assertFalse(fallback)

    def test_scheduling_and_import(self):
        with tempfile.TemporaryDirectory() as td,patch.object(engine,'DB',Path(td)/'test.sqlite'),patch.object(library,'IMPORTS',Path(td)),\
                patch.multiple(server,games=self.gs.copy(),ev=self.ev.copy(),grades={},jobs={},bg=lambda *a:None):
            engine.init()
            best=server.examine(self.g['moves'][5]['fen'],engine.OPEN)['pv'][0]
            self.assertTrue(server.bookmark('1',5))
            for expected in (1,2):
                self.assertTrue(server.attempt('1',5,{'move':best})['correct'])
                self.assertEqual(self.card()[0],expected)
            self.assertAlmostEqual(self.card()[1]-time.time(),3*86400,delta=5)
            server.attempt('1',5,{'move':''})
            level,due=self.card()
            self.assertEqual(level,0)
            self.assertAlmostEqual(due-time.time(),600,delta=5)
            new=server.paste({'pgn':self.g['pgn'],'side':'w'})
            self.assertEqual(server.get(new)['side'],'w')
            self.assertTrue((Path(td)/(new+'.json')).exists())
            import gc;gc.collect()

    def card(self):
        db=engine.connect()
        try:return db.execute('select level,due from cards').fetchone()
        finally:db.close()

    def test_bot(self):
        m=server.examine(chess.STARTING_FEN,skill=0)
        self.assertIn(chess.Move.from_uci(m['move']),chess.Board().legal_moves)

class Account(unittest.TestCase):
    def test_profile_is_isolated(self):
        self.assertEqual(sync.USER,testenv.USER)
        self.assertTrue(sync.HISTORY.is_relative_to(testenv.folder))
        self.assertTrue(engine.DB.is_relative_to(sync.PROFILE))

    def test_setup_validates_before_restarting(self):
        from fastapi import HTTPException
        with patch.object(server.subprocess,'Popen') as spawn,patch.object(server,'shutdown') as stop,patch.object(sync,'save_user') as save:
            for name in ('../x','a b','ab','https://www.chess.com/member/x'):
                with self.assertRaises(HTTPException):server.setup({'user':name})
            with patch.object(sync,'find_player',return_value=None),self.assertRaises(HTTPException) as e:server.setup({'user':'nobody123'})
            self.assertEqual(e.exception.status_code,404)
            spawn.assert_not_called();stop.assert_not_called();save.assert_not_called()
            with patch.object(sync,'find_player',return_value='SomePlayer'):self.assertEqual(server.setup({'user':'someplayer'}),'someplayer')
            self.assertEqual(server.setup({}),'')
            self.assertEqual(spawn.call_count,2)

class PlayerLookup(unittest.TestCase):
    def reply(self,status=200,data=None,kind='application/json',raw=b''):
        from unittest.mock import MagicMock
        r=MagicMock(status_code=status,headers={'Content-Type':kind})
        r.json.return_value=data;r.raw.read.return_value=raw;r.__enter__.return_value=r
        return r

    def test_preview(self):
        sync.preview.cache_clear()
        avatar='https://images.chesscomfiles.com/a.png'
        replies=[self.reply(data=dict(username='SomePlayer',avatar=avatar,last_online=5)),
                 self.reply(data=dict(chess_rapid=dict(last=dict(rating=900)))),self.reply(kind='image/png',raw=b'png')]
        with patch.object(sync.requests,'get',side_effect=replies):p=server.player('SomePlayer')
        self.assertEqual((p['user'],p['ratings'],p['picture']),('SomePlayer',{'rapid':900},'data:image/png;base64,cG5n'))
        with patch.object(sync.requests,'get',return_value=self.reply(404)):self.assertEqual(server.player('missing1'),{})

    def test_picture_only_comes_from_chesscom(self):
        with patch.object(sync.requests,'get') as get:
            for url in (None,'http://images.chesscomfiles.com/a.png','https://example.com/a.png','https://images.chesscomfiles.com@example.com/a.png'):
                self.assertEqual(sync.picture(url),'')
            get.assert_not_called()
            get.return_value=self.reply(kind='text/html',raw=b'<p>')
            self.assertEqual(sync.picture('https://images.chesscomfiles.com/a.png'),'')

if __name__=='__main__':unittest.main()
