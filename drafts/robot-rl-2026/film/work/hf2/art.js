// palette: first block sampled from the reference screenshot, the rest are added variants
const C={paper:'#FAFAFC',haze:'#F4F0F8',mist:'#E8E0F6',ink:'#17131D',night:'#241A3D',
 lav:'#B295FF',iris:'#8E62FA',vio:'#6B36F0',ind:'#5422C6',deep:'#4318A3',plum:'#260B66',
 cream:'#FFE9BF',honey:'#FFCF70',amb:'#FFB121',mari:'#F08C00',coral:'#FF5A4F',pink:'#FF8FD0',sky:'#7CC4FF',mint:'#7FE3BE',g:'#6b6479'};
const K={K:C.ink,W:'#fff',V:C.vio,L:C.lav,D:C.deep,A:C.amb,H:C.honey,M:C.mari,G:'#CFC6E2',R:C.coral,P:C.pink,S:C.sky,T:C.mint,I:C.iris,E:C.cream};
const A={}, mir=r=>r.map(s=>s+[...s].reverse().join(''));
const HEAD=['.......AA.......','.......KK.......','....KKKKKKKK....','...KWWWWWWWWK...','...KWKKKKKKWK...','...KWKAKKAKWK...','...KWKKKKKKWK...','...KWWWWWWWWK...','....KKKKKKKK....'];
A.stand=[...HEAD,'.....KVVVVK.....','..KKKVVVVVVKKK..','..KLKVVAAVVKLK..','..KLKVVAAVVKLK..','..KKKVVVVVVKKK..','.....KDDDDK.....','.....KDKKDK.....','.....KLKKLK.....','....KKKKKKKK....'];
A.cheer=[...HEAD.slice(0,4),'.KK'+'KWKKKKKKWK'+'KK.','KLLKWKAKKAKWKLLK','KLLKWKKKKKKWKLLK','.KLKWWWWWWWWKLK.','.KLKKKKKKKKKKLK.','..KLKVVVVVVKLK..','...KKVVVVVVKK...','....KVVAAVVK....','....KVVAAVVK....','.....KVVVVK.....','.....KDDDDK.....','.....KDKKDK.....','.....KLKKLK.....','....KKKKKKKK....'];
A.down=[...HEAD.slice(0,4),'...KWKKKKKKWK...','...KWKRKKRKWK...','...KWKKKKKKWK...','...KWWWWWWWWK...','....KKKKKKKK....',...A.stand.slice(9)];
const LEGS=['....KDDKKDDKK...','.KKKDDK..KDDLK..','KLLDKK....KKLK..','.KKK......KKK...'];
A.run=['.......AA.......','.......KK.......','....KKKKKKKK....','...KWWWWWWWWK...','...KWWKKKKKKK...','...KWWKAKKAKK...','...KWWKKKKKKK...','...KWWWWWWWWK...','....KKKKKKKK....','.KK..KVVVVK.....','KLLKKVVVVVVKKK..','.KK.KVVAAVVKLLK.','....KVVAAVVK.KK.','.....KVVVVK.....',...LEGS];
A.cover=['.......AA.......','.......KK.......','....KKKKKKKK....','...KWWWWWWWWK...','...KWWKKKKKKK...','...KWWKAKKLLKK..','...KWKLLKKLLLK..','...KWKLLLKKLLK..','....KKKLLKKLLK..','.....KKLLVKLK...','....KVVKKVVKK...','....KVVAAVVK....','....KVVAAVVK....','.....KVVVVK.....',...LEGS];
A.human=['....KKKKKK....','...KMMMMMMK...','..KMMMMMMMMK..','..KMEEEEEEMK..','..KEEKEEKEEK..','..KEEEEEEEEK..','...KEEEEEEK...','....KKKKKK....','..KKPPPPPPKK..','.KEKPPPPPPKEK.','.KEKPPPPPPKEK.','.KKKPPPPPPKKK.','....KWWWWK....','....KWKKWK....','....KEKKEK....','...KKKKKKKK...'];
A.paddle=mir(['...KKK','..KRRR','.KRRRR','.KRRRR','.KRRRR','..KRRR','...KKK','....KM','....KM','....KM','....KK']);
A.racket=mir(['...KKK','..KGWG','.KWGWG','.KGWGW','.KWGWG','..KGWG','...KKK','....KV','.....K','....KA','....KA','....KA','....KK']);
A.fridge=mir(['KKKKKK','KWWWWW','KWWWWW','KWWWWW','KKKKKK','KWWWWW','KWWWWW','KWWWWW','KGGGGG','KGGGGG','KGGGGG','KKKKKK','.KK...']).map((r,j)=>[...r].map((c,i)=>i==9&&[2,3,6,7].includes(j)?'V':c).join(''));
A.arm=['....KKKK........','...KVVVVKK......','..KVLLVVVVK.....','..KVLK.KVVVK....','..KVVK..KKVVK...','.KVVK.....KVK...','.KVVK....KKKKK..','.KVVK....KL.LK..','..KVVK...K...K..','..KVVK..........','.KKKKKK..KKKKK..','.KDDDDK..KAAAK..','KKDDDDKK.KAMAK..','KKKKKKKK.KKKKK..'];
A.plug=['...KKKKKKKK...','...KAKAKAKK...','...KAKAKAKK...','..KKKKKKKKKK..','..KSSSSSSSSK..','..KSSSSSSSSK..','..KSSKKKKSSK..','..KSSKWWKSSK..','..KSSKKKKSSK..','..KSSSSSSSSK..','..KKKKKKKKKK..','.....KVVK.....','.....KVVK.....','.....KVVK.....'];
A.juice=mir(['......','....KK','...KTT','..KKKK','..KWWW','..KAAA','..KAAA','..KAAA','..KAAA','..KMMM','...KKK']).map((r,j)=>j<2?r.slice(0,7)+(j?'KK..':'.KKK')+r.slice(11):r);
A.orange=mir(['....KT','..KKKK','.KAAAA','KAAHAA','KAAAAA','KAAAAA','KAAAAM','.KAAMM','..KKKK']);
A.snow=mir(['....KKK','...KWWW','..KWWWW','..KWWKW','..KWWWW','...KWWW','..KKWWW','.KWWWWW','.KWWWKW','.KWWWWW','.KWWWKW','..KWWWW','...KKKK']).map((r,j)=>j==4?r.slice(0,6)+'MMMM'+r.slice(10):r);
A.boat=mir(['K.........','KKKKKKKKKK','KVVVVVVVVV','.KVAVVAVVA','.KDDDDDDDD','..KKKKKKKK']);
A.medal=mir(['KVVK..','.KVVK.','..KVVK','...KKK','..KAAA','.KAAHA','.KAHAA','.KAAAA','..KAAA','...KKK']);
A.trophy=mir(['.KKKKKK','KKAAHAA','KAKAHAA','KAKAAAA','.KKAAAA','...KAAA','....KKA','.....KA','....KKM','...KMMM','...KKKK']);
A.dish=mir(['...KKK','..KWWW','.KWWGG','KWWGWW','KWWGWW','KWWGWW','.KWWGG','..KWWW','...KKK']);
A.chip=mir(['..K.K.K','..K.K.K','KKKKKKK','..KVVVV','KKKVLLL','..KVLAA','KKKVLAA']);A.chip=[...A.chip,...[...A.chip].reverse()];
A.drone=mir(['KKKK....','.KK.....','.KKKKKKK','...KVVVV','...KVAKK','....KVVV','...K.KKK','..KK....']);
A.clock=['.....KKK.....','......K......','...KKKKKKK...','..KWWWWWWWK..','.KWWWWKWWWWK.','.KWWWWKWWWWK.','.KWWWWKWWWWK.','.KWWWWKKKWWK.','.KWWWWWWWWWK.','.KWWWWWWWWWK.','..KWWWWWWWK..','...KKKKKKK...'];
A.book=['KKKKKKKKKKK','KVVVVVVVVLK','KVAAAAAAVLK','KVVVVVVVVLK','KVVWWWWVVLK','KVVWWWWVVLK','KVVWWWWVVLK','KVVVVVVVVLK','KVVVVVVVVLK','KKKKKKKKKKK','.KGGGGGGGGK','..KKKKKKKKK'];
A.box=['.KKKKKKKKK.','KHHHKMKHHHK','KAAAKMKAAAK','KAAAKKKAAAK','KAAAAAAAAAK','KAAAAAAAAAK','KMMMMMMMMMK','KKKKKKKKKKK'];
A.shoe=['....KKK......','...KVVVK.....','...KVVVKK....','..KVVWVVKKK..','..KVVVWVVVVK.','.KAAAAAAAAAAK','.KKKKKKKKKKK.'];
A.heart=mir(['.KKK..','KPPPK.','KPWPPK','KPPPPP','.KPPPP','..KPPP','...KPP','....KP','.....K']);
A.bolt=['....KKKK','...KAAK.','..KAAK..','.KAAAKK.','KKKAAAK.','..KAAK..','.KAAK...','KAKK....','KK......'];
A.star=mir(['.....K','....KA','....KA','KKKKAA','KAAAAH','.KAAAA','..KAAA','..KAAA','.KAAKK','.KKK..']);
A.cursor=['K.........','KK........','KAK.......','KAAK......','KAAAK.....','KAAAAK....','KAAAAAK...','KAAAAAAK..','KAAAAKKKK.','KAKKAK....','KK.KAAK...','K...KAK...','.....KK...'];
A.bub=['.KKKKKKKKKKK.','KWWWWWWWWWWWK','KWWWWWWWWWWWK','KWWWWWWWWWWWK','KWWWWWWWWWWWK','KWWWWWWWWWWWK','.KKKKKKWWKKK.','......KWK....','......KK.....'];
A.cloud=['.....WWWW.......','...WWWWWWWW.....','.WWWWWWWWWWWWW..','WWWWWWWWWWWWWWWW'];
const URL_={};
function art(n,tint){const k=n+(tint||'');if(URL_[k])return URL_[k];const g=A[n],c=document.createElement('canvas');c.width=Math.max(...g.map(r=>r.length));c.height=g.length;const x=c.getContext('2d');g.forEach((r,j)=>[...r].forEach((q,i)=>{if(K[q]){x.fillStyle=tint||K[q];x.fillRect(i,j,1,1)}}));return URL_[k]={u:c.toDataURL(),w:c.width,h:c.height}}

// extra poses for motion
const PASS=['.....KDDDDK.....','.....KDDKDLK....','....KLLKKKLK....','....KKK..KKK....'];
A.run2=[...A.run.slice(0,9),'.....KVVVVK.....','....KVVVVVVK....','...KKVVAAKLLK...','...KLVVAAVKKK...','.....KVVVVK.....',...PASS];
A.cover2=[...A.cover.slice(0,14),...PASS];
A.face=['.....KKK.....','......K......','...KKKKKKK...','..KWWWWWWWK..','.KWWWWWWWWWK.','.KWWWWWWWWWK.','.KWWWWWWWWWK.','.KWWWWWWWWWK.','.KWWWWWWWWWK.','.KWWWWWWWWWK.','..KWWWWWWWK..','...KKKKKKK...'];

// version 2: the dog, its treat and its owner. All dog poses share one 22 x 18 grid so they can be swapped.
const DH=['............KKKKKKK...','...........KEEEEEEEK..','..........KMMEEEEEEK..','..........KMMEEKEEEKKK','..........KMMEEKEEEEKK','..........KMMEEEEEEEEK','...........KKEEEEEEEEK','............KEEEEKKKK.'];
const lay=(r,o)=>r.map((s,j)=>o[j]?o[j]+s.slice(o[j].length):s);
const DB=['..KEEMMMMEEEEVVVVVK...','..KEMMMMMMEEEEEEEEK...','..KEEMMMMEEEEEEEEEK...','..KEEEEEEEEEEEEEEEK...','..KEEEEEEEEEEEEEEK....'], DL=['..KEKEEKKKKKKEKEEK....','..KEKEEK....KEKEEK....','..KEKEEK....KEKEEK....','..KEKEEK....KEKEEK....','..KKKKKK....KKKKKK....'];
A.dog=[...lay(DH,{4:'KK',5:'KEK',6:'.KEK',7:'.KEKKKKKKKKK'}),...DB,...DL];
A.dog2=[...lay(DH,{6:'KKKK',7:'KEEEKKKKKKKK'}),...DB,...DL];
A.dogr=[...lay(DH,{6:'KKKK',7:'KEEEKKKKKKKK'}),...DB,'.KEEKEEKKKKKKEEKEEK...','KEEK.KEEK..KEEK.KEEK..','KEEK..KEEKKEEK...KEEK.','KKK....KKKKKK.....KKK.','......................'];
const SB=['...........KVVVVVVK...','..........KEEEEEEEK...','........KKEEEEEEEEK...','.......KMMMEEEEEEEK...','......KMMMMEEEEEEEK...','.....KMMMMEEEEKEEEK...','.....KMMMEEEEEKEEEK...','.....KEEEEEEEEKEEEK...','.....KEEEEEEEKKEEEKK..','..KKKKKKKKKKKKKKKKKK..'];
A.sit=[...DH,...lay(SB,{6:'KK',7:'KEKK',8:'.KEEKK'})];
A.sit2=[...DH,...lay(SB,{7:'KKKK',8:'KEEEKK'})];
A.bone=['.KK.....KK.','KAAK...KAAK','KAAAKKKAAAK','.KAAAAAAAK.','KAAAKKKAAAK','KAAK...KAAK','.KK.....KK.'];
A.owner=A.human.map((r,j)=>({8:'KKKKKKKK',9:'KEEPPPPP',10:'KKKKKKKK'}[j]||'....'+r.slice(0,4))+r.slice(4));
A.owner2=A.human.map(r=>'....'+r);
