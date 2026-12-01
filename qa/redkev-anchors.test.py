#!/usr/bin/env python3
"""Actual released Redkev pixels must support unchanged aiming/ground-fire anchors."""
import importlib.util,json,subprocess,math
from PIL import Image
from pathlib import Path
root=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('redkev_geometry',root/'tools/measure-redkev-geometry.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
data=m.load_data();profiles=data['geometry']['13'];boxes=json.loads(subprocess.check_output(['node','-e',"require('./boss-sheets.js');console.log(JSON.stringify([0,1].map(phaseIndex=>ArcadeBossSheets.machineBox({stage:{id:'13-redkev'},phaseIndex,data:{}}))));"],cwd=root,text=True))
checked=0
for phase in [0,1]:
    asset=data['manifest']['phases'][phase];assert asset['ready']
    image,path,metadata,C,_=m.load_atlas(asset);p=profiles[str(phase)];assert p['provenance']['bossSha256']==m.sha(path)
    assert p['provenance']['legacyDrawOffset']==asset['legacyOffset'];assert p['provenance']['legacyDrawScale']==asset['legacyScale'];assert p['provenance']['modernDrawBox']==asset['modernBox']
    modern=asset['modernBox'];assert boxes[phase]==dict(zip(['x','y','w','h'],modern));assert modern[1]+modern[3]==600
    ox,oy=asset['legacyOffset'];sx,sy=asset['legacyScale'];legacy=[-190+380*(1-sx)/2+ox,-510.4+498.4*(1-sy)+oy,380*sx,498.4*sy]
    def supported(box,world):
        full=m.project(C,C,box);x=int(C[0]+(world[0]-full[0])*C[2]/full[2]);y=int(C[1]+(world[1]-full[1])*C[3]/full[3])
        for cell in m.cells(image):assert cell.crop((x-2,y-2,x+3,y+3)).getchannel('A').getextrema()==(255,255),'all16 actual frames must paint a full5x5 neighborhood around fixed gameplay anchor'
    for y in [-222,-175,-88]:supported(legacy,[0,y]);checked+=16
    supported(modern,[1095,545]);checked+=16
    body=m.project(C,p['provenance']['bodyCorePixels'],legacy)
    for kind,base in [('damage',[-147,-510.4,294,498.4]),('contact',[-205,-484,410,484])]:
        r=p['boss'][kind]['rect'];actual=[base[0]+r[0]*base[2],base[1]+r[1]*base[3],base[2]*r[2],base[3]*r[3]]
        assert all(abs(x-y)<1e-9 for x,y in zip(body,actual)),'numeric body uses the exact configured Canvas source projection'
    K=p['provenance']['logicalTargetCorePixels'];vent=m.project(C,K,modern);r=p['targets']['marina-vent']['rect'];actual=[1040+r[0]*110,490+r[1]*110,r[2]*110,r[3]*110]
    assert all(abs(x-y)<1e-9 for x,y in zip(vent,actual));assert vent[0]<=1095<=vent[0]+vent[2] and vent[1]<=545<=vent[1]+vent[3]
    ammo=data['manifest']['projectiles'][phase];assert ammo['ready'];projectiles,path,_,_,_=m.load_atlas(ammo);assert p['provenance']['projectilesSha256']==m.sha(path)
    assert ammo['facing']==('right' if phase==0 else 'left')
    for row,K in enumerate(p['provenance']['projectileCorePixels']):
        assert p['projectiles'][f'orb@{row}']['facing']==ammo['facing']
        assert all(cell.crop((K[0],K[1],K[0]+K[2],K[1]+K[3])).getchannel('A').getextrema()==(255,255) for cell in m.cells(projectiles,[row]))
# The gallery paint sheet also serves row 3 through the separately registered barrage missile.
paint=Image.open(root/'art/redkev-gallery/paint-shots.webp').convert('RGBA')
assert paint.size==(2048,2048)
def check_paint_core(row,rect):
    x,y,w,h=rect
    for cell in m.cells(paint,[row]):
        assert cell.getchannel('A').crop((x,y,x+w,y+h)).getextrema()==(255,255),f'paint row {row} must cover its damage core'
for row,core in enumerate(profiles['1']['provenance']['projectileCorePixels']):
    check_paint_core(row,core)
missile=json.loads(subprocess.check_output(['node','-e',"const fs=require('fs'),vm=require('vm');console.log(JSON.stringify(vm.runInNewContext(fs.readFileSync('density-attacks.js','utf8')+';ArcadeDensityAttacks.missileGeometry[13]')))"],cwd=root,text=True))
mx,my,mw,mh=missile['bounds']
cx,cy,cw,ch=missile['core']
px,py,pw,ph=data['manifest']['projectiles'][1]['rowBounds'][3]
x=math.floor(px+(cx-mx)*pw/mw)
y=math.floor(py+(cy-my)*ph/mh)
right=math.ceil(px+(cx+cw-mx)*pw/mw)
bottom=math.ceil(py+(cy+ch-my)*ph/mh)
check_paint_core(3,(x,y,right-x,bottom-y))
print(f'PASS {checked} actual Redkev5x5 fixed-anchor neighborhoods; source hashes, configured Canvas/body/contact/vent agreement, fixed600baseline, all8 projectile cores and nativeRIGHT/LEFT phases')
