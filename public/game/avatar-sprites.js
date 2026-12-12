(() => {
  'use strict';

  const ink = '#342e39';
  const paper = '#fff2d5';
  const tones = {
    peach: { skin: '#f5c6a3', shade: '#d99879', light: '#ffe2bd', blush: '#e79888', lip: '#9f5751' },
    honey: { skin: '#dca16d', shade: '#b87956', light: '#f5bf84', blush: '#cc806e', lip: '#915047' },
    umber: { skin: '#a46d50', shade: '#824f40', light: '#c98d68', blush: '#ae695e', lip: '#663f3e' }
  };
  const looks = {
    ginkgo: { cloth: '#5d906b', seam: '#3e6454', lit: '#9db681', hair: '#4b3839', lock: '#734e43', glint: '#956a51' },
    runner: { cloth: '#e47863', seam: '#a85050', lit: '#ffa58a', hair: '#543c3e', lock: '#815146', glint: '#a87355' },
    lens:   { cloth: '#596485', seam: '#404967', lit: '#8793ae', hair: '#493b49', lock: '#655063', glint: '#866878' },
    maker:  { cloth: '#42878a', seam: '#38636b', lit: '#7ab1a3', hair: '#574239', lock: '#7e5942', glint: '#aa7851' }
  };

  function layer(color, d) {
    return '<path fill="' + color + '" d="' + d + '"/>';
  }

  // Every occupied cell is one pixel. Combine same-colour runs into one path.
  function pixels(x, y, drawing, colors) {
    const paths = new Map();
    drawing.forEach((row, line) => {
      for (let i = 0; i < row.length;) {
        const start = i;
        const mark = row[i++];
        while (i < row.length && row[i] === mark) i++;
        if (mark === '.') continue;
        const d = 'M' + (x + start) + ' ' + (y + line) + 'h' + (i - start) + 'v1H' + (x + start) + 'z';
        paths.set(mark, (paths.get(mark) || '') + d);
      }
    });
    return Array.from(paths, ([mark, d]) => layer(colors[mark], d)).join('');
  }

  // Hairlines are drawn over the forehead so the fringe can frame each face.
  const haircuts = {
    ginkgo: [
      '..........###', '.......###bbb###..##', '.....##cbbbbbbbb##b#',
      '...##ccbbcccccbbbbb##', '..#bbbbcddccbbbbbcbbb#', '.#bbbcccccbbbbbbccccb##',
      '.#bbccbbbbbbccbbbccbbbb#', '##bbbbbbbbcccbbbbbbbbbb#',
      '#bbbccbbcccbbbccbbbcbb##', '#bbcbbbbb#bbbccbbbbbcb#',
      '#bbbbbb##.##bbbbb##bbb#', '#bbbb##.....##bb#..#bb#',
      '.#bb#.........##....#b#', '.#bb#...............#b#', '..#b#...............##', '..##'
    ],
    runner: [
      '.....####', '...##bccb#..######', '..#bccbbcb##bbccbb##',
      '.#bcbbccbbbcbbccccbb##', '.#bcbcccbbbbcccbbbbcbb#',
      '.#bbbbb##bbbbbccbbbbcb#', '..#bbb#aabbcbbbbbcbbbb##',
      '...##aarraabbbcccbbbbbb#', '...#arbccbrraaabbbcccbb#',
      '..#bbbcbbbbbrraaaaabbbb#', '..#bcbbb##bbbbbrrraabbb#',
      '..#bbb##..###bbbbbbrrab#', '..#bb#.......####bbbbbb#',
      '..#b#............###bb#', '..#b#...............#b#', '..##................##'
    ],
    lens: [
      '..........##', '.........#pp#', '......####pp####',
      '....##pppppppppp####', '..##pppqqqqqqppppppp##', '.#pppqqqpppppppppppppp#',
      '#pppqqppppppppppppppppp#', '#pppppppppppppppppppaaap#',
      '#pppppppppvvvvvvvvpppaap#', '.#ppvvvvvvbbbbbbbbvvvvp#',
      '..#vbbbbbbbccbbbbbbbbv#', '..#bbccbbbccbbccbbbbbb#',
      '..#bbbbbb#bbbbbbb##bbb#', '..#bbbb##.##bbb##..#bb#',
      '..#bbb#.....###.....#b#', '..#bb#..............#b#', '..#bb#..............#b#', '..#b#................#'
    ],
    maker: [
      '.........#####', '......###ccbbc###', '....##bccddccbbbb##',
      '...#bccccccbbcccbbb##', '..#bbccbbbbbccddccbbb#',
      '.#bbccbbbbcccccbbbccbb#', '.#bbbbbbcccbbbbbbbbbbb#',
      '.#bbbbbccbbbbbccbbbbbb#', '.#bcbbbccbbbbccccbbbcb#',
      '.#bbbbbbbbbbb##bbbccbb#', '.#bbbb#bbbb##..#bbbbbb#',
      '.#bb##.####.....##bbbb#', '..#b#.............##bb#', '..#b#...............#b#', '..##................##'
    ]
  };

  function hair(look, colors) {
    return pixels(6, look === 'maker' ? 2 : 1, haircuts[look], {
      '#': ink, b: colors.hair, c: colors.lock, d: colors.glint,
      p: '#715978', q: '#a18391', v: '#4c4059', a: '#f2c56a', r: '#c96158'
    });
  }

  function face(t) {
    const base = pixels(6, 8, [
      '.....##############', '....#ssssssssssssss#', '...#stttttttttttttts#',
      '...#sttttttttttttttts#', '...#sttttttttttttttts#', '...#sttttttttttttttts#',
      '...#sttttttttttttttts#', '.###sttttttttttttttts##', '#ttssttttttttttttttts1t#',
      '#t1ssttttttttttttttts1t#', '#t1sstttttttttttttttsst#', '.###sttttttttttttttts##',
      '...#sttttttttttttttts#', '....#sttttttttttttts#', '....#sstttttttttttts#',
      '.....#sstttttttttts#', '......#sstttttttts#', '.......##sssssss##', '.........#######'
    ], { '#': ink, s: t.shade, t: t.skin, '1': t.blush });
    return base +
      layer(t.blush, 'M10 19h4v2h-3v-1h-1zM23 19h3v2h-3z') +
      layer(t.shade, 'M18 18h1v2h2v1h-3z') + layer(t.light, 'M17 19h1v1h-1z');
  }

  function expression(look, t) {
    const brows = look === 'runner' ? 'M11 14h1v-1h3v1h-3v1h-1zM21 14h4v1h-4z'
      : 'M11 14h1v-1h4v1h-4v1h-1zM21 13h4v1h1v1h-1v-1h-4z';
    const mouth = look === 'runner'
      ? layer(ink, 'M15 22h7v1h-1v1h-5v-1h-1z') + layer(paper, 'M16 22h5v1h-5z')
      : layer(t.lip, 'M15 22h1v1h4v-1h2v1h-1v1h-5v-1h-1z');
    return layer(looks[look].hair, brows) +
      layer(paper, 'M12 16h4v3h-4zM21 16h4v3h-4z') +
      layer(ink, 'M12 16h4v2h-1v1h-2v-2h-1zM21 16h4v1h-1v2h-2v-2h-1z') +
      layer('#fff9e9', 'M14 16h1v1h-1zM23 16h1v1h-1z') + mouth;
  }

  function glasses() {
    return pixels(8, 14, [
      '..#######....#######', '.#.......#..#.......#', '##.......####.......##',
      '.#.......#..#.......#', '.#.......#..#.......#', '..#.....#....#.....#', '...#####......#####'
    ], { '#': '#3b4648' }) + layer('#d9d1a3', 'M11 14h3v1h-3zM23 14h3v1h-3z');
  }

  function clothes(look, c, t) {
    const outline = 'M13 25h10v2h4v1h3v1h2v2h2v3h1v6H1v-6h1v-3h2v-2h2v-1h3v-1h4z';
    const jacket = 'M12 28h12v1h4v1h3v2h2v3h1v5H2v-5h1v-3h2v-2h3v-1h4z';
    const cut = {
      ginkgo: layer(paper, 'M13 28h10v3h-1v2h-1v3h-1v4h-4v-4h-1v-3h-1v-2h-1z') +
        layer(c.seam, 'M12 27h2v3h2v4h1v6h-2v-5h-2v-3h-2v-2h-2v-1h3zM22 27h2v2h3v1h-2v2h-2v3h-2v5h-2v-6h1v-4h2z') +
        layer(c.lit, 'M10 28h3v2h1v2h-2v-2h-2zM23 28h3v2h-2v2h-2v-2h1zM6 34h6v2H6z') +
        layer('#d7ba7c', 'M9 35h1v1H9zM21 36h1v1h-1z'),
      runner: layer(c.seam, 'M10 27h4v2h2v2h4v-2h2v-2h4v3h-3v2h-2v2h-2v6h-2v-7h-2v-2h-2v-1h-3z') +
        layer(paper, 'M11 28h2v2h2v1h-3v-1h-1zM23 28h2v2h-1v1h-3v-1h2zM4 31h3v2H5v3H3v-3h1zM29 31h3v2h1v3h-2v-3h-2zM18 33h1v7h-1z') +
        layer('#ffce80', 'M17 32h2v2h-2zM23 34h4v1h-4z'),
      lens: layer(c.lit, 'M6 32h2v2H6zM23 30h3v2h-2v1h-2v-2h1z') +
        layer(paper, 'M12 27h12v2h-2v1h-8v-1h-2z') +
        layer('#be815a', 'M9 28h2v2h1v3h1v4h2v3h-3v-3h-1v-4h-1v-3H9z') +
        layer(c.seam, 'M16 32h5v1h-5zM17 35h4v1h-4z'),
      maker: layer(c.seam, 'M10 27h4v2h2v2h4v-2h2v-2h4v3h-3v3h-3v7h-2v-8h-3v-1h-3v-2h-2z') +
        layer(c.lit, 'M10 28h3v1h2v2h-2v-1h-3zM23 28h3v2h-2v1h-2v-2h1zM6 33h7v5H7v-1H6z') +
        layer('#f3c775', 'M8 32h1v3H8zM10 31h1v4h-1zM19 34h1v1h-1zM19 37h1v1h-1z')
    };
    return layer(ink, outline) + layer(c.cloth, jacket) +
      layer(c.seam, 'M3 35h2v5H2v-3h1zM31 33h2v3h1v4h-4v-4h1z') +
      layer(t.shade, 'M14 24h8v5h-1v1h-6v-1h-1z') +
      layer(t.skin, 'M16 26h5v3h-1v1h-3v-1h-1z') + cut[look];
  }

  function wave(c, t) {
    return pixels(0, 20, [
      '...##', '.##tt###', '.#tst#tt#', '##tst#tt#', '#ttttttt#.##',
      '#tsttttt##t#', '.#ttttttttt#', '.#tttthttt#', '..#tttttt#',
      '...#ssst#', '...#llll#', '...#cccc##', '...#cccccc#', '....#ccccc#',
      '....#ddcccc#', '.....#ddccc#', '......##ccc#', '........###'
    ], { '#': ink, t: t.skin, s: t.shade, h: t.light, l: c.lit, c: c.cloth, d: c.seam });
  }

  const items = {
    book: [
      '..########', '.#eeeeeee#', '#eeaaaaaa##', '#aabbbaaaa#', '#abbbbaaaa#',
      '#abaaaaaaa#', '#abaffffaa#', '#abaaaaaaa#', '#abaaattta#', '#abaaaastt#', '.#########'
    ],
    camera: [
      '.......####', '..###.#bbbb#', '.###########', '#pbbbeeeebbb#', '#aaae####eaa#',
      '#aae#ccfc#ea#', '#aae#cadc#ea#', '#aae#dccd#ea#', '#aaae####ett#', '.#####ee#stt#', '.........###'
    ],
    leaf: [
      '..###.###', '.#ggg#yyg##', '#ggyygyyygg#', '#gyyyggyygg#', '.#yyyggyg##',
      '..##yygg#', '....##g#', '......#b#', '.......#b##', '.......#ttt#', '........#st#'
    ]
  };

  function heldItem(item, t) {
    if (!Object.prototype.hasOwnProperty.call(items, item)) return '';
    return pixels(item === 'leaf' ? 22 : 21, item === 'leaf' ? 28 : 29, items[item], {
      '#': ink, a: item === 'book' ? '#ad6052' : '#495761', b: item === 'book' ? '#d58666' : '#977855',
      p: '#f0a163', e: item === 'book' ? '#f4dfaa' : '#98a6a1', c: '#587580', d: '#334750',
      f: paper, t: t.skin, s: t.shade, g: '#be914c', y: '#f1c959'
    });
  }

  function sprite(options = {}, pose = 'idle') {
    const { look: choice, tone, item } = options || {};
    const look = Object.prototype.hasOwnProperty.call(looks, choice) ? choice : 'ginkgo';
    const colors = looks[look];
    const skin = Object.prototype.hasOwnProperty.call(tones, tone) ? tones[tone] : tones.peach;
    const bob = look === 'lens' ? layer(ink, 'M9 9h18v4h2v5h1v7h1v2h-3v1h-4v-3H13v3H8v-1H6v-2h1v-8h1v-5h1z') +
      layer(colors.hair, 'M8 17h3v9H8zM25 16h3v8h1v2h-3v-1h-1z') : '';
    return '<svg xmlns="http://www.w3.org/2000/svg" width="36" height="40" viewBox="0 0 36 40" shape-rendering="crispEdges" aria-hidden="true" focusable="false">' +
      bob + clothes(look, colors, skin) + face(skin) + expression(look, skin) + hair(look, colors) +
      (look === 'maker' ? glasses() : '') + (pose === 'wave' ? wave(colors, skin) : '') + heldItem(item, skin) + '</svg>';
  }

  window.CampusLooks = Object.assign(window.CampusLooks || {}, { sprite });
})();
