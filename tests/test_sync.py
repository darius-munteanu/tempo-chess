"""Archive and recognition regressions. No network traffic or personal data writes."""
import testenv, datetime, json, tempfile, time, unittest
from pathlib import Path
from unittest.mock import Mock, patch
import library, setups, sync, server, engine

class Archive(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.folder=Path(tmp.name)
        swap=patch.object(sync,'HISTORY',self.folder)
        swap.start()
        self.addCleanup(swap.stop)
        sync.write(self.folder/'last_history',str(int(time.time())))
        self.month=datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m')
        self.dest=self.folder/(self.month+'.json')
        self.row=dict(url='https://www.chess.com/game/live/123456789',end_time=1234,pgn='1. d4 *',uuid='fresh-uuid')

    def test_cache_keeps_newer_game(self):
        self.assertEqual(sync.merge(self.dest,[],[self.row]),(1,True))
        ts=self.dest.stat().st_mtime_ns
        self.assertEqual(sync.merge(self.dest,[self.row],[]),(0,False))
        self.assertEqual(self.dest.stat().st_mtime_ns,ts)
        self.assertEqual(json.loads(self.dest.read_text()),[self.row])

    def test_separate_publication_caches(self):
        pgn=Mock(text='[Link "https://www.chess.com/game/live/fresh-uuid"]')
        response=Mock()
        response.json.return_value={'games':[self.row]}
        def check(session,suffix,game=''):
            if suffix.endswith('/pgn'):return pgn
            if suffix==self.month.replace('-','/'):
                self.assertEqual(game,'fresh-uuid')
                return response
        with patch.object(sync,'get',side_effect=check):
            out=sync.fetch()
        self.assertEqual(out,dict(added=1,changed=True,lag=False))
        self.assertIn('123456789',self.dest.read_text())
        with patch.object(sync,'get',side_effect=lambda s,f,*args:pgn if f.endswith('/pgn') else None):
            self.assertFalse(sync.fetch()['changed'])
        self.assertIn('123456789',self.dest.read_text())

    def test_pgn_only_waits_for_details(self):
        pgn=Mock(text='[Link "https://www.chess.com/game/live/fresh-uuid"]')
        with patch.object(sync,'get',side_effect=lambda s,f,*args:pgn if f.endswith('/pgn') else None):
            self.assertTrue(sync.fetch()['lag'])
        self.assertFalse(self.dest.exists())

    def test_rate_limit_stops_requests(self):
        session=Mock()
        session.get.return_value=Mock(status_code=429,headers={'Retry-After':'180'})
        with patch.object(sync,'retry_at',0):
            with self.assertRaises(RuntimeError):sync.get(session,'archives')
            with self.assertRaises(RuntimeError):sync.get(session,'archives')
        self.assertEqual(session.get.call_count,1)

    def test_queued_link_rechecks_after_cached_unfinished_game(self):
        month=self.month.replace('-','/')
        now=int(time.time())
        row=dict(self.row,end_time=now,pgn='[Result "1-0"]\n\n1. e4 1-0')
        pending=dict(row,pgn='[Result "*"]\n\n1. e4 *')
        requests=[]
        def feed(session,suffix,game=''):
            if suffix!=month:return None
            requests.append(game)
            response=Mock(headers={'ETag':'snapshot'})
            response.json.return_value={'games':[pending if len(requests)==1 else row]}
            return response
        with patch.multiple(sync,get=feed,validators={}),patch.object(sync.time,'time') as clock:
            clock.return_value=now
            self.assertEqual(sync.fetch(target='123456789',watch='600')['added'],0)
            clock.return_value+=sync.WATCH_INTERVAL
            self.assertEqual(sync.fetch(target='123456789',watch='600')['added'],1)
            self.assertEqual(sync.fetch(manual=True)['added'],0)
        self.assertEqual(requests[0]['game'],requests[1]['game'])
        self.assertNotEqual(requests[0]['check'],requests[1]['check'])
        self.assertNotIn('game',requests[2])
        self.assertEqual(requests[1]['check'],requests[2]['check'])
        self.assertEqual(len(json.loads(self.dest.read_text())),1)

    def test_foreground_coalesces_multiple_tabs(self):
        import threading
        with patch.multiple(server,last_quick=0,fresh_until=0,wake=threading.Event()),patch.object(server.time,'monotonic') as t:
            t.return_value=100
            server.do_sync({'foreground':True})
            self.assertTrue(server.wake.is_set())
            server.wake.clear()
            server.last_quick=100
            t.return_value=102
            server.do_sync({'foreground':True})
            self.assertFalse(server.wake.is_set())
            t.return_value=120
            server.do_sync({'foreground':True})
            self.assertTrue(server.wake.is_set())

    def test_idle_check_skips_review(self):
        with patch.object(server,'status',server.status.copy()),patch.object(server,'grades',{'a':[]}),patch.object(sync,'fetch',return_value=dict(added=0,changed=False,lag=False)),patch.object(server,'refresh') as refresh,patch.object(engine,'index') as index:
            server.pipeline(True)
            refresh.assert_not_called()
            index.assert_not_called()
            self.assertFalse(server.status['error'])

class Familiar(unittest.TestCase):
    def test_shapes_and_long_think(self):
        g=library.decode(testenv.record('1. d4 {[%clk 0:10:00]} g6 {[%clk 0:10:00]} 2. Bf4 {[%clk 0:09:58]} Bg7 {[%clk 0:09:55]} '
            '3. Nf3 {[%clk 0:09:50]} Nf6 {[%clk 0:09:50]} 4. e3 {[%clk 0:09:45]} O-O {[%clk 0:09:45]} '
            '5. h4 {[%clk 0:09:40]} d5 {[%clk 0:08:00]} 6. Bd3 {[%clk 0:09:30]} c5 {[%clk 0:07:58]} 1-0',white='opponent',black=testenv.USER))
        self.assertEqual(g['side'],'b')
        self.assertEqual(setups.matches(g),dict(london=3,hpush=9,bishops=11))
        self.assertEqual(list(setups.pauses(g)),[9])
        self.assertNotIn(9,setups.pauses(dict(g,side='w')))


class FastPickup(unittest.TestCase):
    def test_watch_only_publishes_matching_result(self):
        import threading
        g=dict(kind='rapid',tc='600',id='123456789')
        data={g['id']:g}
        with patch.multiple(server,games=data,watch=None,wake=threading.Event(),status={}):
            server.do_watch(dict(gid='123456790',tc='600'))
            self.assertTrue(server.current_watch())
            data['123456791']=dict(g,id='123456791')
            server.finish_watch()
            self.assertNotIn('ready',server.status)
            data['123456790']=dict(g,id='123456790')
            server.finish_watch()
            self.assertEqual(server.status['ready'],'123456790')
            self.assertIsNone(server.current_watch())
            server.do_watch(dict(tc='600'))
            self.assertNotIn('ready',server.status)
            data['123456792']=dict(g,id='123456792',tc='300')
            server.finish_watch()
            self.assertTrue(server.current_watch())
            data['123456793']=dict(g,id='123456793',tc='600+0')
            server.finish_watch()
            self.assertEqual(server.status['ready'],'123456793')
            server.do_watch(dict(cancel=True))
            self.assertNotIn('ready',server.status)

    def test_finished_game_found_before_monthly_archive(self):
        now=int(time.time())
        month=datetime.datetime.fromtimestamp(now,datetime.timezone.utc).strftime('%Y/%m')
        game=dict(url='https://www.chess.com/game/live/123456789',end_time=now,rules='chess',
            time_class='rapid',time_control='600',pgn='[Result "1-0"]\n[Link "https://www.chess.com/game/live/abc-123"]\n\n1. d4 1-0')
        unfinished=dict(game,url=game['url']+'1',pgn='[Result "*"]\n\n1. d4 *')
        live=Mock(headers={'ETag':'current'})
        live.json.return_value={'games':[unfinished,game]}
        monthly=Mock()
        monthly.json.return_value={'games':[unfinished]}
        def feeds(session,suffix,game=''):
            if suffix=='live/600/0':return live
            if suffix==month+'/pgn':return Mock(text=live.json()['games'][1]['pgn'])
            if suffix==month:return monthly
        with tempfile.TemporaryDirectory() as tmp,patch.multiple(sync,HISTORY=Path(tmp),get=feeds,validators={}):
            sync.write(Path(tmp)/'last_history',str(now))
            out=sync.fetch(watch='600')
            self.assertEqual(out,dict(changed=True,added=1,lag=False))
            self.assertEqual(sync.validators,{'live/600/0':'current'})
            monthly.json.return_value={'games':[dict(game,uuid='abc-123')]}
            self.assertEqual(sync.fetch(watch='600')['added'],0)
            rows=json.loads((Path(tmp)/(month.replace('/','-')+'.json')).read_text())
            self.assertEqual(len(rows),1)
            self.assertEqual(rows[0]['uuid'],'abc-123')

    def test_tricky_keeps_original_grade_and_needs_a_reply_gap(self):
        import study
        m=dict(fen='r1b2rk1/pp3ppp/n1p5/4q3/8/4B1P1/1P3PBP/R2Q1RK1 w - - 6 16',uci='e3d4')
        r=dict(i=30,grade='Good')
        v=dict(pv=['f1e1'])
        a=dict(cp=0,pv=['e5d6'],san=['Qd6'],alt=dict(cp=90,san=['Qg5']))
        self.assertEqual(study.practical_threat(m,None,r,v,a)['kind'],'attack')
        self.assertEqual(r['grade'],'Good')
        self.assertIsNone(study.practical_threat(m,None,r,dict(pv=['e3d4']),a))
        self.assertIsNone(study.practical_threat(m,None,r,v,dict(a,alt=dict(cp=5,san=['Qg5']))))
        self.assertIsNone(study.practical_threat(m,None,dict(r,grade='Blunder'),v,a))
