(function () {
  'use strict';

  // The common ink outline belongs to the whole set. Each stamp adds three
  // thread colours of its own. Dots leave the cloth underneath visible.
  var ink = '#3b3042';
  var stamps = {
    library: {
      colors: ['#28776f', '#eeb85d', '#fff0bd'],
      rows: [
        '................',
        '................',
        '..#####..#####..',
        '.#ccccb##bcccc#.',
        '##ccbbb##bbbcc##',
        '#accbcc##cccbca#',
        '#accccc##ccccca#',
        '#acbbbc##cbbbca#',
        '#accccc##ccccca#',
        '#acbbbc##cbbbca#',
        '#accccc##ccccca#',
        '#abbbbb##bbbbba#',
        '#aaaaaa##aaaaaa#',
        '.######aa######.',
        '.......##.......',
        '................'
      ]
    },
    museum: {
      colors: ['#b55344', '#e89255', '#ffdc9f'],
      rows: [
        '................',
        '.......##.......',
        '.....##bb##.....',
        '...##bbccbb##...',
        '.##bbccbbccbb##.',
        '.##############.',
        '..#bbbbbbbbbb#..',
        '..#ac#aa##aca#..',
        '..#cc#a##a#cc#..',
        '..#aa#accc#aa#..',
        '..#ac#ac#c#ca#..',
        '..#cc#a###acc#..',
        '.##bbb#..#bbb##.',
        '.#cccccccccccc#.',
        '.##############.',
        '................'
      ]
    },
    park: {
      colors: ['#4a9b65', '#e16f79', '#ffd46f'],
      rows: [
        '................',
        '......###.......',
        '.....#bbb#......',
        '..###bcbc###....',
        '.#bbbbbccbbb#...',
        '.#bb#cccb#bb#...',
        '..#bbcccbbb#....',
        '...#bb#bbb#.....',
        '....##a###......',
        '......#a#..###..',
        '..###.#a#.#aa#..',
        '..#aa##a##aa#...',
        '...#aaaaaaa#....',
        '....###a###.....',
        '......#a#.......',
        '.......##.......'
      ]
    },
    west12: {
      colors: ['#d16a57', '#eab85b', '#ffedba'],
      rows: [
        '................',
        '..###......###..',
        '.#aba#....#aba#.',
        '#abbba####abbba#',
        '.#aa##bbbb##aa#.',
        '..##bccccccb##..',
        '..#bcc#cccccb#..',
        '.#bccccc#ccccb#.',
        '.#bc#ccc#cc#cb#.',
        '.#bccccc###ccb#.',
        '.#bccccccccccb#.',
        '..#bccc#ccccb#..',
        '...#bbccccbb#...',
        '..#aa######aa#..',
        '..###......###..',
        '................'
      ]
    },
    east9: {
      colors: ['#db705d', '#e5a741', '#ffe4a1'],
      rows: [
        '................',
        '..........###...',
        '.........#aaa#..',
        '........#acaaa#.',
        '.......#ccacaa#.',
        '......#bcacca#..',
        '.....#bcbccc#...',
        '....#bcbbbc#....',
        '...#bcbbbc#.....',
        '..#bcbbbc#......',
        '..#cbbb#........',
        '.#cccb#.........',
        '.#cc##..........',
        '.###............',
        '.##.............',
        '................'
      ]
    },
    field: {
      colors: ['#537ab0', '#e77955', '#ffeac0'],
      rows: [
        '................',
        '................',
        '................',
        '..###..###......',
        '.#aca##bbb#.....',
        '.#aaccbbcb#.....',
        '.#aaaaccbbb#....',
        '.#aaabbccbbb#...',
        '.#aabbbccbbbb##.',
        '##aabbbaaabbccb#',
        '#ccaaaaabbbbbbb#',
        '#cccccccccccccc#',
        '.##############.',
        '................',
        '................',
        '................'
      ]
    },
    gym: {
      colors: ['#338a8a', '#e99254', '#f7edbe'],
      rows: [
        '.........####...',
        '.......##aaaa##.',
        '......#aacaccaa#',
        '.....#accacacca#',
        '.....#acaacaaac#',
        '.....#accacacca#',
        '.....#aaaacaaac#',
        '......#accacca#.',
        '......##aaaa##..',
        '.....#b#####....',
        '....#bb#........',
        '...#bb#.........',
        '..#bc#..........',
        '.#bb#...........',
        '..##............',
        '................'
      ]
    },
    wutong: {
      colors: ['#b75c49', '#edb45c', '#fff0c5'],
      rows: [
        '......b..b......',
        '.....bb.bb......',
        '.....b..b.......',
        '......b..b......',
        '................',
        '.###########....',
        '.#cbbbbbbbc####.',
        '.#accccccca#cc#.',
        '.#aaccccaca#..#.',
        '.#aaacbaaca#bb#.',
        '..#aaabaaa####..',
        '...#aaaaa#......',
        '.###bbbbb#####..',
        '.#ccccccccccc#..',
        '..###########...',
        '................'
      ]
    },
    lake: {
      colors: ['#288685', '#64c8ba', '#f4c56e'],
      rows: [
        '................',
        '................',
        '......###.......',
        '.....#ccc##.....',
        '....##ccaaa##...',
        '.#..#abbbbaaa#..',
        '#a##abbbbbbcca#.',
        '#aabbbabbb#ccb#.',
        '.#aabbbabbbcccb#',
        '#aabbabbbbbbba#.',
        '#a##aaaaabbba#..',
        '.#..##aaacc##...',
        '......##cc#.....',
        '........##......',
        '................',
        '................'
      ]
    },
    mountain: {
      colors: ['#358369', '#80b77c', '#ffe2a1'],
      rows: [
        '................',
        '.......##.......',
        '......#cc#......',
        '......#cc#......',
        '.....#cccc#.....',
        '....#cbbccc#....',
        '....#bababb#....',
        '...#bbbabaaa#...',
        '..#bbbaabbaaa#..',
        '..#bbaabbaaba#..',
        '.#bbbaabbaaaaa#.',
        '.#bbaabbbbaaaa#.',
        '#bbaabbbbbaaaaa#',
        '#aaabbbbbaaaaaa#',
        '.##############.',
        '................'
      ]
    },
    southgate: {
      colors: ['#90828d', '#d19166', '#ffdfa2'],
      rows: [
        '................',
        '................',
        '.###........###.',
        '.#c#........#c#.',
        '##b##########b##',
        '#cccccccccccccc#',
        '##bbbbbbbbbbbb##',
        '.#a##cccccc##a#.',
        '.#c##########c#.',
        '.#c#........#c#.',
        '.#c#........#c#.',
        '.#b#........#b#.',
        '.#b#........#b#.',
        '##aa#......#aa##',
        '#####......#####',
        '................'
      ]
    },
    ribbon: {
      colors: ['#a54651', '#d99c48', '#ffe397'],
      rows: [
        '................',
        '......####......',
        '....##bccc##....',
        '...#bcbbcccb#...',
        '...#bcccbbcb#...',
        '..#bccbcccbbc#..',
        '..#bcbbcbccbc#..',
        '...#bcccbbcb#...',
        '...#bcccbbcb#...',
        '....##bbbb##....',
        '....#a####a#....',
        '...#aab##baa#...',
        '...#aba##aba#...',
        '..#aba#..#aba#..',
        '..####....####..',
        '................'
      ]
    }
  };

  function campusStamp(id) {
    var stamp = Object.prototype.hasOwnProperty.call(stamps, id) ? stamps[id] : stamps.ribbon;
    var colors = [ink].concat(stamp.colors);
    var paths = ['', '', '', ''];
    stamp.rows.forEach(function (row, y) {
      for (var x = 0; x < row.length;) {
        var start = x;
        var pixel = row[x++];
        while (x < row.length && row[x] === pixel) x++;
        var layer = '#abc'.indexOf(pixel);
        if (layer >= 0) {
          paths[layer] += 'M' + (start * 2) + ' ' + (y * 2) + 'h' + ((x - start) * 2) + 'v2H' + (start * 2) + 'z';
        }
      }
    });
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32" shape-rendering="crispEdges" aria-hidden="true" focusable="false">' +
      paths.map(function (path, i) { return '<path fill="' + colors[i] + '" d="' + path + '"/>'; }).join('') +
      '</svg>';
  }

  window.campusStamp = campusStamp;
})();
