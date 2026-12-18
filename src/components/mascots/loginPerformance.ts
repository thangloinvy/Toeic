type Point = [number, number];
type Expression = { id: string; center: Point; donor: Point; size: Point; peak: Point };
type GestureLayer = { id: string; pivot: Point; outline: Point[]; turn: number };
type Pose = { id: string; expressions: Expression[]; gesture: GestureLayer };

const trio: Pose[] = [
  { id: 'firefly', expressions: [
    { id: 'left-eye', center: [105.6,256], donor: [122,251], size: [12,16], peak: [104,13] },
    { id: 'right-eye', center: [183,226.5], donor: [169,233], size: [12,16], peak: [104,13] },
  ], gesture: { id: 'lantern', pivot: [236,146], outline: [[228,150],[240,149],[253,158],[271,169],[273,202],[258,215],[221,214],[211,193],[215,170]], turn: -5 } },
  { id: 'sprout', expressions: [
    { id: 'left-eye', center: [389,212], donor: [406,210], size: [12,17], peak: [105,12] },
    { id: 'right-eye', center: [489,178], donor: [473,182], size: [11,16], peak: [105,12] },
  ], gesture: { id: 'mitt', pivot: [530,271], outline: [[510,268],[522,252],[533,236],[558,231],[574,243],[572,266],[555,283],[538,290],[519,284]], turn: -8 } },
  { id: 'sun', expressions: [
    { id: 'left-eye', center: [675,232], donor: [690,232], size: [11,15], peak: [105,14] },
    { id: 'right-eye', center: [755,254], donor: [741,250], size: [11,15], peak: [105,14] },
  ], gesture: { id: 'star', pivot: [708,378], outline: [[675,334],[700,327],[724,329],[749,348],[741,369],[736,395],[747,407],[710,411],[675,403],[681,376],[670,356]], turn: 2.1 } },
];

const hero: Pose = { id: 'sprout-hero', expressions: [
  { id: 'left-eye', center: [251,220], donor: [268,217], size: [13,19], peak: [104,12] },
  { id: 'right-eye', center: [353,188], donor: [333,194], size: [15,19], peak: [104,12] },
  { id: 'smile', center: [317,245], donor: [317,205], size: [33,27], peak: [104,111] },
], gesture: { id: 'wave', pivot: [468,291], outline: [[437,244],[445,239],[453,241],[457,245],[465,229],[476,224],[490,222],[501,226],[509,235],[512,248],[507,267],[496,286],[485,295],[467,297],[453,291],[443,281],[437,269],[435,255]], turn: -5 } };

// The bookshelf's quiet illustration has a separate lantern and downcast eyes.
const bookshelf: Pose = { id: 'bookshelf-firefly', expressions: [
  { id: 'left-eye', center: [81,143], donor: [93,135], size: [6,6], peak: [102,18] },
  { id: 'right-eye', center: [122,143], donor: [137,134], size: [7,7], peak: [104,18] },
  { id: 'smile', center: [103,157], donor: [103,145], size: [7,3], peak: [112,125] },
], gesture: { id: 'lantern', pivot: [214,63], outline: [
  [208,64],[219,63],[229,69],[238,76],[241,90],[238,104],[229,114],
  [214,117],[203,112],[196,101],[195,88],[202,74],
], turn: -5 } };

const fixed = (...k: number[]) => ({ a: 0, k: k.length === 1 ? k[0] : k });
const keys = (rows: [number, ...number[]][]) => ({
  a: 1, k: rows.map(([t, ...s]) => ({ t, s, i: { x: [.42], y: [1] }, o: { x: [.27], y: [0] } })),
});
const polygon = (v: Point[]) => ({ v, i: v.map(() => [0,0]), o: v.map(() => [0,0]), c: true });
function ellipse([x,y]: Point,[a,b]: Point) {
  const k=.55228475;
  return {v:[[x+a,y],[x,y+b],[x-a,y],[x,y-b]],
    i:[[0,-k*b],[k*a,0],[0,k*b],[-k*a,0]],o:[[0,k*b],[-k*a,0],[0,-k*b],[k*a,0]],c:true};
}
const mask = (k: ReturnType<typeof polygon> | ReturnType<typeof ellipse>, mode: 'a' | 's' = 'a') =>
  ({ inv:false, mode, pt:{a:0,k}, o:fixed(100), x:fixed(0) });

export function loginPerformance(url: string, width: number, height: number, cell: number, cells: number, scene: 'login' | 'bookshelf' = 'login') {
  const pose = scene === 'bookshelf' ? bookshelf : cells === 3 ? trio[cell] : hero;
  const w = width / cells, ox = cell * w;
  const layer = (ind: number, part: string) => ({
    ty:2, ind, refId:'felt', nm:part, ln:`${scene}-${pose.id}-${part}`, ip:0, op:48, st:0, sr:1, hasMask:true,
  });
  const face = pose.expressions.flatMap(({id,center:[x,y],donor,size,peak},i) => {
    const t = id === 'smile' ? 10 : 18 + cell * 3;
    const end = id === 'smile' ? 33 : t+8;
    const fade=keys([[0,0],[t,0],[t+2,100],[end,100],[end+2,0],[47,0]]);
    return [
      {...layer(i*2+1,id), masksProperties:[mask(ellipse([x,y],size))],ks:{
        a:fixed(x,y,0),p:fixed(x-ox,y,0),r:fixed(0),o:fade,
        s:keys([[0,100,100,100],[t+2,100,100,100],[t+5,...peak,100],[end,100,100,100],[47,100,100,100]]),
      }},
      {...layer(i*2+2,id+'-felt'), masksProperties:[mask(ellipse(donor,size))],ks:{
        a:fixed(...donor,0),p:fixed(x-ox,y,0),r:fixed(0),o:fade,s:fixed(105,105,100),
      }},
    ];
  });
  const {id,pivot:[x,y],outline,turn} = pose.gesture;
  return {v:'5.13.0',fr:30,ip:0,op:48,w,h:height,nm:`${scene}-${pose.id}`,
    assets:[{id:'felt',w:width,h:height,u:'',p:url,e:1}],
    layers:[...face,
      {...layer(20,id),masksProperties:[mask(polygon(outline))],ks:{
        a:fixed(x,y,0),p:fixed(x-ox,y,0),s:fixed(100,100,100),o:fixed(100),
        r:keys([[0,0],[5,0],[13,turn],[21,-turn*.33],[30,turn*.17],[43,0],[47,0]]),
      }},
      {...layer(21,'steady-body'),masksProperties:[
        mask(polygon([[ox,0],[ox+w,0],[ox+w,height],[ox,height]])),mask(polygon(outline.map(([u,v])=>{
          const overlap = id === 'wave' && v > 283 ? .86 : 1;
          return [x+(u-x)*overlap,y+(v-y)*overlap] as Point;
        })),'s'),
      ],ks:{a:fixed(0,0,0),p:fixed(-ox,0,0),r:fixed(0),o:fixed(100),s:fixed(100,100,100)}},
    ]};
}
