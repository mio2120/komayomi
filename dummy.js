// コマ読み: ダミー作品(実データ /data/works.json がないときだけ index.html が読み込む)
// 実際の作品が十分に載ったら、このファイルと index.html の loadDummy をまとめて削除してよい。
// 読み込まれると window.KOMAYOMI_DUMMY に { works, art } を入れる。
(function(){
// ダミー作品の一覧: [タイトル, ジャンル, 色相(絵の色), あらすじ, 効果音]
// 最後の .map で、画面側が使う形(id, title, genre ...)に変換する。hue と sfx はダミーの絵にだけ使う
const works=[
["ネコと宇宙の郵便屋","SF",200,"月まで荷物を届ける猫の配達員。今日の宛先は、誰もいないはずの裏側。","ドン"],
["放課後ブレードランナー","学園",350,"陸上部の転校生は、なぜか毎日同じ時間に消える。","ダッ"],
["深夜のラーメン探偵","コメディ",20,"事件の鍵は、のびる前の一杯にある。","ズズ"],
["隣の席の魔王さま","ファンタジー",280,"席替えで魔王の隣になった。勇者の私が最初に困ったこと。","ゴゴ"],
["灯台守のレシピ","日常",160,"岬の灯台で、毎晩ひとつだけ料理を作る人の話。","コト"],
["雨の日だけの探偵社","ミステリー",230,"依頼人は雨の日にしか現れない。傘の持ち主は誰か。","ザー"],
["百年後の野球","SF",120,"ルールが変わった未来で、まだバットを振る少年。","カキーン"],
["ひとり旅の妖怪","ファンタジー",320,"人間の電車に乗りたい。小さな妖怪の大冒険。","ガタン"],
["図書室のゆうれい部","学園",260,"部員は幽霊だけ。顧問は、生きている私ひとり。","ヒソ"],
["スパイは朝が弱い","コメディ",40,"世界を救う任務の日、目覚ましが鳴らなかった。","ハッ"]
].map((w,i)=>({id:i,title:w[0],genre:w[1],hue:w[2],blurb:w[3],sfx:w[4],author:"サンプル作者"+(i+1)}));
const LINES=["これが、最初の一通だった。","「間に合うか?」","……その夜、すべてが変わった。","「まだ終わってない!」","つづく"];

// ダミー作品の絵をSVGで描く。p はページ番号、cover が true なら表紙
function art(w,p,cover){
  const h=w.hue,a=`hsl(${h} 70% 62%)`,b=`hsl(${(h+40)%360} 75% 88%)`,c=`hsl(${h} 45% 18%)`;
  const id=`d${w.id}_${p}_${cover?1:0}`;
  let rays="";for(let i=0;i<24;i++){const t=i/24*Math.PI*2,u=(i+.5)/24*Math.PI*2;rays+=`<path d="M150 190 L${150+400*Math.cos(t)} ${190+400*Math.sin(t)} L${150+400*Math.cos(u)} ${190+400*Math.sin(u)}Z" fill="${c}" opacity=".13"/>`}
  const ex=(p*53+w.id*37)%90;
  if(cover) return `<svg viewBox="0 0 300 400" preserveAspectRatio="xMidYMid slice"><defs><pattern id="${id}" width="10" height="10" patternUnits="userSpaceOnUse"><circle cx="5" cy="5" r="2.2" fill="${c}" opacity=".25"/></pattern></defs><rect width="300" height="400" fill="${b}"/><rect width="300" height="400" fill="url(#${id})"/><circle cx="150" cy="170" r="105" fill="${a}" stroke="${c}" stroke-width="5"/><text x="150" y="215" text-anchor="middle" font-family="Dela Gothic One,sans-serif" font-size="110" fill="#fff" stroke="${c}" stroke-width="5" paint-order="stroke">${w.sfx.slice(0,2)}</text><rect x="0" y="318" width="300" height="82" fill="${c}"/><text x="150" y="366" text-anchor="middle" font-family="Dela Gothic One,sans-serif" font-size="${w.title.length>9?19:24}" fill="#fff">${w.title}</text></svg>`;
  const bubble=`<g transform="translate(${30+ex},${40+(p%2)*30})"><ellipse cx="90" cy="34" rx="84" ry="32" fill="#fff" stroke="${c}" stroke-width="3"/><text x="90" y="40" text-anchor="middle" font-family="Noto Sans JP,sans-serif" font-weight="700" font-size="13" fill="${c}">${LINES[(p+w.id)%LINES.length]}</text></g>`;
  return `<svg viewBox="0 0 300 420" preserveAspectRatio="xMidYMid slice"><defs><pattern id="${id}" width="9" height="9" patternUnits="userSpaceOnUse"><circle cx="4.5" cy="4.5" r="1.8" fill="${c}" opacity=".28"/></pattern></defs><rect width="300" height="420" fill="${b}"/><rect y="${200+p*12}" width="300" height="220" fill="url(#${id})"/>${rays}<rect x="14" y="14" width="272" height="392" fill="none" stroke="${c}" stroke-width="4"/><circle cx="${110+ex}" cy="${230-p*8}" r="${58+p*6}" fill="${a}" stroke="${c}" stroke-width="4"/><circle cx="${95+ex}" cy="${220-p*8}" r="6" fill="${c}"/><circle cx="${128+ex}" cy="${220-p*8}" r="6" fill="${c}"/><text x="${215-ex/3}" y="${370}" text-anchor="middle" font-family="Dela Gothic One,sans-serif" font-size="64" fill="#fff" stroke="${c}" stroke-width="5" paint-order="stroke" transform="rotate(-8 215 370)">${w.sfx}</text>${bubble}</svg>`;
}

window.KOMAYOMI_DUMMY={works,art};
})();
