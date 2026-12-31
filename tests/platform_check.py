#! python 3
"""Run from Rhino 8 ScriptEditor in a blank millimetre document.
The supplied GH files and examples are never overwritten. The report path
is printed at the end. It contains no printer validation or approval.
"""
from pathlib import Path
import datetime, hashlib, json, platform, shutil, tempfile, traceback
import Rhino
here=Path(__file__).resolve().parent.parent
def sha(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()
def run():
    if not __debug__: raise RuntimeError('Run with Python assertions enabled')
    if Rhino.RhinoDoc.ActiveDoc is None or Rhino.RhinoDoc.ActiveDoc.ModelUnitSystem!=Rhino.UnitSystem.Millimeters:
        raise RuntimeError('Start a Rhino 8 millimetre document')
    osname=platform.system()
    parent=Path(globals().get('EVIDENCE_DIR',here))
    dest=Path(tempfile.mkdtemp(prefix='CoilPath-check-'+osname+'-',dir=str(parent)))
    print('CoilPath evidence',dest)
    report=dict(result='incomplete',platform=osname,release=platform.release(),architecture=platform.machine(),
                rhino=str(Rhino.RhinoApp.Version),time_utc=datetime.datetime.now(datetime.timezone.utc).isoformat(),
                printer_verified=False,checks=[],files={})
    def save():
        (dest/'platform.json').write_text(json.dumps(report,indent=2),encoding='utf8')
    save()
    with tempfile.TemporaryDirectory() as td,(dest/'checks.log').open('w',encoding='utf8') as log:
        try:
            out=Path(td)
            (out/'tests').mkdir()
            for p in [here/'CoilPath.gh',here/'CoilPath.en.gh',here/'tests/rhino_test.py',*sorted((here/'examples').glob('*'))]:
                if p.is_file():
                    r=p.relative_to(here)
                    (out/r).parent.mkdir(parents=True,exist_ok=True)
                    shutil.copyfile(p,out/r)
                    report['files'][r.as_posix()]=sha(p)
            for name in ['rhino_test','calibration_check','curves_check','relief_check']:
                p=(out if name=='rhino_test' else here)/'tests'/(name+'.py')
                env={'ROOT':out,'OUT':dest,'LOGFILE':log,'__file__':str(p),'__name__':'__main__'}
                exec(compile(p.read_text(encoding='utf8'),str(p),'exec'),env)
                if name=='rhino_test':
                    for f in ['results.json','results.en.json']:
                        actual=json.loads((out/'tests'/f).read_text(encoding='utf8'))
                        baseline=json.loads((here/'tests'/f).read_text(encoding='utf8'))
                        for key in ['cases','blocked','rejected','file_checks','sha256']:
                            assert actual[key]==baseline[key],(f,key)
                        shutil.copyfile(out/'tests'/f,dest/f)
                    for sample in (here/'examples').glob('*Motion.*'):
                        assert sample.read_text(encoding='utf8')==(out/'examples'/sample.name).read_text(encoding='utf8'),sample.name
                report['checks'].append(name)
                save()
            for r,digest in report['files'].items():
                assert sha(here/r)==digest,r
            report['result']='passed'
        except Exception:
            report['result']='failed'
            print(traceback.format_exc(),file=log)
            raise
        finally:save()
    print('Platform regression passed. Evidence at',dest)
if __name__=='__main__':run()
