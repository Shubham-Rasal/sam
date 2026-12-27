// Your slides. Replace both; they are here to show each helper once. Calls are drawn in the order you write them.
slide(() => {
  title('A cache answers before the database has to');
  const you = person(130, 390);
  text(130, 486, 'Visitor', { anchor: 'middle' });
  region(400, 135, 900, 530, 'Your servers');
  const app = box(465, 325, 200, 115, 'blue', 'App\nlooks in the\ncache first');
  arrow([[you, 'right', .45], [app, 'left', .45]], { label: 'request' });
  const cache = box(1010, 180, 215, 105, 'green', 'Cache\nfast, may be old');
  arrow([[app, 'top', .7], [700, 235], [cache, 'left']], { label: '1. ask', at: .6 });
  const db = box(1000, 505, 230, 110, 'yellow', 'Database\nslow, always correct');
  arrow([[app, 'bottom', .7], [710, 545], [db, 'left', .55]], { color: 'red', dash: true, label: '2. only on a miss', at: .62 });
  arrow([[db, 'top', .55], [cache, 'bottom', .5]], { label: 'fill' });
  text(60, 715, 'most requests stop at step 1, so the database only sees the misses', { color: MUTE });
}, { draw: 8, hold: 4 });

slide(() => {
  title('Every entry needs a way to leave');
  const fresh = oval(270, 290, 220, 120, 'green', 'Fresh\nserve it');
  const old = diamond(690, 275, 240, 160, 'yellow', 'Too old?');
  arrow([[fresh, 'right'], [old, 'left']]);
  const gone = oval(1105, 292, 230, 120, 'red', 'Expired\nfetch again');
  arrow([[old, 'right'], [gone, 'left']], { label: 'yes' });
  arrow([[old, 'bottom'], [520, 465], [fresh, 'bottom', .6]], { label: 'no' });
  line([60, 565], [1310, 560], { color: '#ced4da', dash: true });
  text(60, 640, 'pick the age limit from how wrong\nan old answer is allowed to be', { size: 28, color: MUTE });
}, { draw: 6, hold: 5.5 });
