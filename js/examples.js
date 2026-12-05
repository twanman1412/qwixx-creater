/* Example card descriptions shown in the "Examples" menu. */
(function (root) {
  'use strict';
  var EXAMPLES = [
    {
      id: 'classic',
      name: 'Classic',
      source: [
        '# The classic card: two rows going up, two rows going down.',
        'card "Classic"',
        'row red:    2-12',
        'row yellow: 2-12',
        'row green:  12-2',
        'row blue:   12-2',
        ''
      ].join('\n')
    },
    {
      id: 'mixed',
      name: 'Mixed colours',
      source: [
        '# Every row mixes colours. The lock takes the colour of the last cell.',
        'card "Mixed colours"',
        'row: yellow 2-4  | blue 5 6   | green 7-10 | red 11 12',
        'row: red 2 3     | green 4-7  | blue 8 9   | yellow 10-12',
        'row: blue 12-10  | yellow 9-7 | red 6-4    | green 3 2',
        'row: green 12 11 | red 10-7   | yellow 6 5 | blue 4-2',
        ''
      ].join('\n')
    },
    {
      id: 'shuffled',
      name: 'Shuffled numbers (fixed)',
      source: [
        '# Each row has its own fixed number order.',
        'card "Shuffled numbers"',
        'row red:    10 6 2 8 3 4 12 5 9 7 11',
        'row yellow: 9 12 4 6 7 2 5 8 11 3 10',
        'row green:  8 2 10 12 6 9 7 4 5 11 3',
        'row blue:   5 7 11 9 12 3 8 10 2 6 4',
        ''
      ].join('\n')
    },
    {
      id: 'random',
      name: 'Random shuffle (seeded)',
      source: [
        '# shuffle( ... ) mixes cells in a random but repeatable order.',
        '# Change the seed to get a different card; keep it to get the same one.',
        'card "Random"',
        'seed 2026',
        'row red:    shuffle(2-12)',
        'row yellow: shuffle(2-12)',
        'row green:  shuffle(2-12)',
        'row blue:   shuffle(2-12)',
        ''
      ].join('\n')
    },
    {
      id: 'chaos',
      name: 'Random colours and numbers',
      source: [
        '# Shuffle colours and numbers together: every cell keeps its colour.',
        'card "Chaos"',
        'seed confetti',
        'row: lock=red    | shuffle(red 2-4 yellow 5-7 green 8-10 blue 11 12)',
        'row: lock=yellow | shuffle(red 2 3 yellow 4-6 green 7-9 blue 10-12)',
        'row: lock=blue   | shuffle(red 10-12 yellow 7-9 green 4-6 blue 2 3)',
        'row: lock=green  | shuffle(red 5-7 yellow 2-4 green 11 12 blue 8-10)',
        ''
      ].join('\n')
    },
    {
      id: 'multicolour',
      name: 'Multicolour cells',
      source: [
        '# Join colours with / to split cells into stripes (up to four).',
        '# Each stripe counts for its own colour, so red/yellow scores for both.',
        'card "Multicolour"',
        'row: red 2-5       | red/yellow 6 7   | yellow 8-12',
        'row: yellow 2-4    | yellow/green 5-8 | green 9-12',
        'row: green 12-9    | green/blue 8-5   | blue 4-2',
        'row: blue 12 11    | black/grey/white 10-4 | red/yellow/green/blue 3 2',
        ''
      ].join('\n')
    },
    {
      id: 'six',
      name: 'Six colours, English',
      source: [
        '# Custom colours, six rows, English labels and three penalties.',
        'card "Rainbow"',
        'lang en',
        'penalties 3',
        'color mint #2bb39b',
        'row red:    2-12',
        'row orange: 2-12',
        'row yellow: 2-12',
        'row mint:   12-2',
        'row blue:   12-2',
        'row purple: 12-2',
        ''
      ].join('\n')
    },
    {
      id: 'short',
      name: 'Short rows & custom scoring',
      source: [
        '# Short rows with a custom points table and no lock on the last row.',
        'card "Short game"',
        'lang en',
        'scoring 1 2 4 7 11 16 22 29',
        'penalty 3',
        'row red:    2 4 6 8 10 12',
        'row yellow: 3 5 7 9 11',
        'row green:  12 10 8 6 4 2',
        'row blue lock=none: 11 9 7 5 3',
        ''
      ].join('\n')
    },
    {
      id: 'all3',
      name: 'All three photo cards',
      source: [
        '# Several cards in one description. Settings before the first',
        '# "card" line apply to every card.',
        'lang nl',
        '',
        'card "Classic"',
        'row red:    2-12',
        'row yellow: 2-12',
        'row green:  12-2',
        'row blue:   12-2',
        '',
        'card "Mixed colours"',
        'row: yellow 2-4  | blue 5 6   | green 7-10 | red 11 12',
        'row: red 2 3     | green 4-7  | blue 8 9   | yellow 10-12',
        'row: blue 12-10  | yellow 9-7 | red 6-4    | green 3 2',
        'row: green 12 11 | red 10-7   | yellow 6 5 | blue 4-2',
        '',
        'card "Shuffled numbers"',
        'row red:    10 6 2 8 3 4 12 5 9 7 11',
        'row yellow: 9 12 4 6 7 2 5 8 11 3 10',
        'row green:  8 2 10 12 6 9 7 4 5 11 3',
        'row blue:   5 7 11 9 12 3 8 10 2 6 4',
        ''
      ].join('\n')
    }
  ];
  if (typeof module !== 'undefined' && module.exports) module.exports = EXAMPLES;
  root.CARD_EXAMPLES = EXAMPLES;
})(typeof window !== 'undefined' ? window : globalThis);
