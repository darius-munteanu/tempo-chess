"""One row for every graded decision that crossed the review threshold."""

def report(games,grades):
    rows={}
    for gid,g in games.items():
        graded=grades.get(gid)
        if graded is None:continue
        rows[gid]=[dict(i=r['i'],grade=r['grade'],theme=r['theme'],phase=r['phase'],loss=r['loss'],
                        san=g['moves'][r['i']]['san']) for r in graded if r['error']]
    return rows
