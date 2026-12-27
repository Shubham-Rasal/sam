// Your slides. Replace both; they are here to show each helper once. Calls are drawn in the order you write them.
slide(() => {
  title('A cache answers before the database has to');
  person(200, 560);
  text(200, 700, 'Visitor', { size: 32, bold: true });
  region(560, 190, 1280, 740, 'Your servers');
  box(640, 460, 300, 190, 'blue', 'App', 'looks in the\ncache first');
  arrow([[270, 555], [638, 555]], { label: 'request', at: [410, 520] });
  box(1400, 260, 340, 190, 'green', 'Cache', 'fast, may be\nout of date');
  arrow([[790, 458], [790, 355], [1398, 355]], { label: '1. ask', at: [1090, 322] });
  box(1400, 680, 340, 190, 'amber', 'Database', 'slow, always\ncorrect');
  arrow([[790, 652], [790, 775], [1398, 775]], { color: C.red[0], dash: true, label: '2. only on a miss', at: [1090, 740] });
  arrow([[1570, 678], [1570, 452]], { label: 'fill', at: [1590, 565], anchor: 'start' });
  text(80, 1010, 'Most requests stop at step 1, so the database only sees the misses.', { size: 32, anchor: 'start', color: MUTE });
}, { draw: 8, hold: 3.5 });

slide(() => {
  title('Every entry needs a way to leave');
  oval(420, 400, 360, 190, 'green', 'Fresh', 'serve it');
  diamond(960, 400, 400, 250, 'amber', 'Too old?');
  oval(1500, 400, 360, 190, 'red', 'Expired', 'fetch again');
  arrow([[604, 400], [756, 400]]);
  arrow([[1164, 400], [1316, 400]], { label: 'yes', at: [1236, 368] });
  arrow([[960, 528], [690, 690], [450, 500]], { curve: true, label: 'no', at: [690, 634] });
  line([80, 800], [1840, 800], { color: '#ced4da', dash: true });
  text(80, 880, 'Pick the age limit from how wrong an old answer is allowed to be.', { size: 32, anchor: 'start', color: MUTE });
}, { draw: 6, hold: 3.5 });
