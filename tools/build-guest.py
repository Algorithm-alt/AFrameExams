"""Original resort guest. Bake a single skinned mesh and three in-place cycles into GLB.
Run with Python + NumPy. Metres, Y up, neutral gaze towards -Z.
"""
import json
import struct
from math import acos, atan2, cos, hypot, pi, sin, tau
from pathlib import Path

import numpy as np


nodes, origins, vertices, colours, joints, weights, triangles = [], [], [], [], [], [], []


def bone(name, parent, x, y, z=0):
    i = len(nodes)
    p = np.array([x, y, z], float)
    origins.append(p)
    if parent is not None:
        nodes[parent].setdefault('children', []).append(i)
        p = p - origins[parent]
    nodes.append(dict(name=name, translation=p.tolist()))
    return i


hips = bone('Pelvis', None, 0, .958)
chest = bone('Spine', hips, 0, 1.03)
head = bone('Head', chest, 0, 1.515)
limbs = []
for s, side in [(-1, 'Left'), (1, 'Right')]:
    thigh = bone(side+'Thigh', hips, s*.096, .958)
    shin = bone(side+'Shin', thigh, s*.096, .527)
    shoe = bone(side+'Foot', shin, s*.096, .096)
    upper = bone(side+'UpperArm', chest, s*.214, 1.397)
    lower = bone(side+'Forearm', upper, s*.259, 1.096)
    limbs.append((s, thigh, shin, shoe, upper, lower))


def loft(j, colour, rings, n=12, blend=None):
    """Join elliptical cross sections (centre x,y,z and x,z radii)."""
    rgb = (np.array(list(bytes.fromhex(colour)))/255)**2.2
    start = len(vertices)
    for row, (x,y,z,rx,rz) in enumerate(rings):
        other, mix = blend.get(row, (0,0)) if blend else (0,0)
        for k in range(n):
            angle = tau*k/n
            vertices.append((x+rx*cos(angle), y, z+rz*sin(angle)))
            colours.append(rgb)
            joints.append((j,other,0,0))
            weights.append((1-mix,mix,0,0))
        if row:
            for k in range(n):
                a = start + (row-1)*n + k
                b = start + (row-1)*n + (k+1)%n
                triangles.extend([(a,a+n,b+n),(a,b+n,b)])
    end = len(vertices)-n
    for k in range(1,n-1):
        triangles.extend([(start,start+k,start+k+1),(end,end+k+1,end+k)])


def oval(j, colour, x,y,z, rx,ry,rz, n=10):
    loft(j,colour,[(x,y+ry*sin(a),z,rx*cos(a),rz*cos(a))
                    for a in (-1.47,-.85,0,.85,1.47)],n)


def band(j, colour, x,y,z, rx,h,rz, n=12):
    loft(j,colour,[(x,y-h/2,z,rx,rz),(x,y+h/2,z,rx,rz)],n)


skin, tan, hair = 'b57350','955034','332327'
linen, seam, trim = '64bbb0','357971','daeade'
khaki, cuff, cream = 'dbc29b','b99c72','fff6e3'
hide, saddle, gold = '603925','aa6036','f6c66c'
loft(hips,khaki,[(0,.872,0,.145,.095),(0,.934,.005,.194,.13),(0,1.043,0,.16,.106)])
loft(chest,linen,[(0,.966,0,.197,.144),(0,1.03,0,.182,.138),(0,1.14,0,.171,.113),
                   (0,1.31,0,.204,.132),(0,1.405,0,.228,.116),(0,1.449,0,.195,.092),
                   (0,1.476,0,.079,.077)],16,{0:(hips,.75),1:(hips,.4)})
band(hips,seam,0,.977,0,.198,.012,.145,16)
band(chest,skin,0,1.51,0,.067,.15,.068)
loft(chest,seam,[(0,1.44,0,.122,.095),(0,1.49,0,.077,.081)])
band(chest,trim,0,1.489,0,.08,.009,.083)
for i in range(4):
    oval(chest,cream,0,1.375-i*.056,-.132,.008,.008,.006,6)

# Face, hairline, sunglasses and woven sun hat.
loft(head,skin,[(0,1.51,-.03,.047,.065),(0,1.548,-.02,.083,.093),
                (0,1.62,0,.103,.116),(0,1.716,0,.102,.113),(0,1.77,0,.063,.08)],16)
oval(head,hair,0,1.68,.048,.108,.12,.088,14)
oval(head,skin,0,1.607,-.113,.018,.024,.024)
oval(head,tan,0,1.566,-.111,.029,.004,.004)
oval(head,gold,0,1.65,-.118,.03,.004,.006)
for s in [-1,1]:
    oval(head,skin,s*.101,1.62,0,.019,.032,.02)
    oval(head,hair,s*.094,1.677,.002,.017,.046,.058)
    oval(head,'20343a',s*.049,1.643,-.11,.045,.031,.012)
    oval(head,gold,s*.099,1.65,-.055,.005,.005,.06)
loft(head,'ebc783',[(0,1.709,0,.193,.204),(0,1.721,0,.194,.205),
                    (0,1.736,0,.122,.141),(0,1.812,0,.104,.123),
                    (0,1.828,0,.094,.11),(0,1.813,0,.078,.094)],24)
band(head,'284841',0,1.754,0,.123,.034,.141,24)
band(head,gold,0,1.735,0,.124,.005,.142,24)

for s, thigh, shin, shoe, upper, lower in limbs:
    x = s*.096
    loft(thigh,khaki,[(x,.608,0,.084,.09),(x,.77,0,.093,.11),
                      (x,.925,0,.103,.124),(x,.98,0,.09,.09)],12,{3:(hips,.7)})
    band(thigh,cuff,x,.626,0,.087,.035,.094)
    loft(shin,skin,[(x,.086,0,.037,.043),(x,.195,0,.039,.044),(x,.377,.008,.062,.073),
                    (x,.481,0,.054,.058),(x,.527,0,.058,.066),(x,.57,0,.064,.074),
                    (x,.68,0,.073,.082)],12,{4:(thigh,.5),5:(thigh,1),6:(thigh,1)})
    band(shin,cream,x,.124,0,.041,.06,.048)
    band(shoe,cuff,x,.016,-.052,.065,.032,.136)
    loft(shoe,cream,[(x,.028,-.052,.066,.137),(x,.059,-.052,.064,.135),
                     (x,.08,-.035,.063,.111),(x,.124,.01,.052,.067)])
    for i in range(3):
        oval(shoe,'c7beae',x,.088+i*.009,-.104+i*.019,.038,.005,.006,6)
    oval(shoe,seam,x,.082,.067,.042,.028,.015)
    loft(upper,linen,[(s*.251,1.198,0,.074,.08),(s*.24,1.31,0,.083,.092),
                      (s*.219,1.393,0,.083,.086),(s*.2,1.438,0,.038,.049)])
    band(upper,seam,s*.25,1.209,0,.077,.032,.083)
    band(upper,trim,s*.25,1.213,0,.078,.007,.084)
    loft(lower,skin,[(s*.281,.81,0,.03,.038),(s*.275,.95,0,.048,.051),
                     (s*.263,1.039,0,.056,.056),(s*.259,1.096,0,.05,.054),
                     (s*.255,1.146,0,.059,.06),(s*.25,1.25,0,.062,.066)],
         10,{3:(upper,.5),4:(upper,1),5:(upper,1)})
    oval(lower,skin,s*.282,.767,-.004,.036,.085,.052)
    oval(lower,skin,s*.256,.784,-.039,.019,.045,.024)
    if s>0:
        band(lower,hide,.28,.844,0,.042,.035,.046)
        oval(lower,gold,.317,.844,0,.009,.024,.024)

# Leather cross-body strap, folded satchel and brass fastener.
for s in [-1,1]:
    loft(chest,hide,[(-.141,1.04,s*.09,.027,.012),(-.07,1.15,s*.119,.026,.012),
                     (.035,1.31,s*.137,.026,.012),(.117,1.423,s*.094,.026,.012),
                     (.143,1.459,0,.026,.016)],8)
loft(chest,saddle,[(-.093,.985,.126,.098,.044),(-.093,1.0,.126,.126,.061),
                   (-.093,1.161,.126,.124,.057),(-.093,1.18,.126,.113,.043)])
band(chest,hide,-.093,1.132,.134,.128,.09,.065)
band(chest,gold,-.093,1.083,.199,.018,.031,.005,8)

# Bake opposing feet with a linear stance phase and a lifted recovery phase.
# Solve both leg links for ankle position, then counter-rotate the shoe.
def rotation(x=0,y=0,z=0):
    a,b,c = x/2,y/2,z/2
    return [sin(a)*cos(b)*cos(c)+cos(a)*sin(b)*sin(c),
            cos(a)*sin(b)*cos(c)-sin(a)*cos(b)*sin(c),
            cos(a)*cos(b)*sin(c)+sin(a)*sin(b)*cos(c),
            cos(a)*cos(b)*cos(c)-sin(a)*sin(b)*sin(c)]


def pose(mode,t):
    run, idle = mode=='Run', mode=='Idle'
    phase = tau*t
    stance = .29 if run else .51
    reach = (2.64 if run else 1.52)*stance/2
    bob = sin(phase*2-pi*2*stance+pi/2)
    height = .958 if idle else (.884-.056*bob if run else .901+.035*bob)
    # Keep the planted ankle within reach even at the ends of a long stride.
    contact = t % .5
    if not idle and contact <= stance:
        offset = reach*(2*contact/stance-1)
        height = min(height, .096 + (.862**2-offset**2)**.5)
    frame = {(hips,'translation'):[0,height,0]}
    def turn(j,*angles):
        frame[j,'rotation']=rotation(*angles)
    twist = sin(phase)*(.022 if idle else .13 if run else .084)
    turn(chest,-(.18 if run else .036)+.012*cos(phase),twist,.019*sin(phase))
    turn(head,.105 if run else .024,-twist*.65+.064*cos(phase) if idle else -twist*.6)
    for s,thigh,shin,shoe,upper,lower in limbs:
        u = (t+(0 if s<0 else .5))%1
        v = max(0,(u-stance)/(1-stance))
        back = reach*(2*u/stance-1) if u<stance else reach*cos(pi*v)
        lift = (.24 if run else .102)*sin(pi*v)**1.6
        down = height-.096-lift
        bend = acos(min(1,hypot(down,back)/.862))
        hip = atan2(-back,down)+bend
        turn(thigh,0 if idle else hip)
        turn(shin,0 if idle else -2*bend)
        turn(shoe,0 if idle else 2*bend-hip-(.75 if run else .29)*sin(pi*v)**2)
        swing = -cos(tau*(u-stance/2)+pi/2)
        turn(upper,-.12+(.044*sin(phase)*s if idle else swing*(.64 if run else .37))-(.29 if run else 0),0,s*.045)
        turn(lower,1.22 if run else .22+.06*cos(tau*u))
    return frame


# Minimal binary glTF writer. All joint bind axes are aligned in the rest pose.
data, views, accessors = bytearray(), [], []


def accessor(values, shape, dtype='<f4', bounds=False):
    arr = np.asarray(values,dtype=dtype)
    data.extend(bytes(-len(data)%4))
    views.append(dict(buffer=0,byteLength=arr.nbytes,byteOffset=len(data)))
    data.extend(arr.tobytes())
    entry = dict(bufferView=len(views)-1,count=len(arr),type=shape,
                 componentType={'<f4':5126,'<u2':5123,'u1':5121}[dtype])
    if bounds:
        entry.update(min=np.atleast_1d(arr.min(axis=0)).tolist(),max=np.atleast_1d(arr.max(axis=0)).tolist())
    accessors.append(entry)
    return len(accessors)-1


points = np.asarray(vertices)
faces = np.asarray(triangles)
a,b,c = points[faces].transpose(1,0,2)
normals = np.zeros_like(points)
cross = np.cross(b-a,c-a)
for col in faces.T:
    np.add.at(normals,col,cross)
normals /= np.maximum(1e-10,np.linalg.norm(normals,axis=1,keepdims=True))
attributes = dict(POSITION=accessor(points,'VEC3',bounds=True),NORMAL=accessor(normals,'VEC3'),
                  COLOR_0=accessor(colours,'VEC3'),JOINTS_0=accessor(joints,'VEC4','u1'),WEIGHTS_0=accessor(weights,'VEC4'))
primitive = dict(attributes=attributes,indices=accessor(faces.flatten(),'SCALAR','<u2'),material=0)
bind = np.tile(np.eye(4),(len(nodes),1,1))
bind[:,3,:3] = -np.asarray(origins)
skin_data = dict(joints=list(range(len(nodes))),skeleton=hips,inverseBindMatrices=accessor(bind,'MAT4'))
nodes.append(dict(name='Guest',mesh=0,skin=0))
clips=[]
for name,seconds,steps in [('Idle',3.6,16),('Walk',.95,32),('Run',.66,32)]:
    frames=[pose(name,i/steps) for i in range(steps+1)]
    times=accessor(np.linspace(0,seconds,steps+1),'SCALAR',bounds=True)
    channels,samplers=[],[]
    for j,path in frames[0]:
        samples=[f[j,path] for f in frames]
        channels.append(dict(sampler=len(samplers),target=dict(node=j,path=path)))
        samplers.append(dict(input=times,output=accessor(samples,'VEC4' if path=='rotation' else 'VEC3')))
    clips.append(dict(name=name,channels=channels,samplers=samplers))
doc=dict(asset=dict(version='2.0',generator='Algorithm Haven / build-guest.py'),scene=0,
         scenes=[dict(nodes=[hips,len(nodes)-1])],nodes=nodes,skins=[skin_data],animations=clips,
         meshes=[dict(primitives=[primitive])],materials=[dict(pbrMetallicRoughness=dict(metallicFactor=0,roughnessFactor=.82))],
         accessors=accessors,bufferViews=views,buffers=[dict(byteLength=len(data))])
header=json.dumps(doc,separators=(',',':')).encode()
header+=b' '*(-len(header)%4)
out=Path(__file__).resolve().parents[1]/'assets/models/guest.glb'
out.write_bytes(struct.pack('<4sIIII',b'glTF',2,28+len(header)+len(data),len(header),0x4e4f534a)+header+
                struct.pack('<II',len(data),0x004e4942)+data)
print(out.name,len(vertices),'vertices,',len(faces),'triangles,',len(origins),'bones,',out.stat().st_size,'bytes')
