export const LEGEND_ITEMS = [
  { swatch: 'dot-cluster', title: 'Zoomed-out clusters', desc: 'Combined count of agency + system nodes in an area' },
  { swatch: 'dot-agency', title: 'Agency stops', desc: 'Individual GTFS stops (blue when zoomed in)' },
  { swatch: 'dot-system', title: 'System nodes', desc: 'Merged stops across agencies (orange when zoomed in)' },
  { swatch: 'line-system-link', title: 'System node links', desc: 'Orange dotted lines to member agency stops on hover' },
  { swatch: 'dot-origin', title: 'Origin', desc: 'Green dot — selected start or route origin' },
  { swatch: 'dot-destination', title: 'Destination', desc: 'Red dot — selected end or route destination' },
  { swatch: 'line-walk', title: 'Walk', desc: 'Grey dotted line — walking between stops' },
  { swatch: 'line-transit', title: 'Transit', desc: 'Cyan solid line — bus / rail leg on a route' },
];

export const INSTRUCTION_STEPS = [
  {
    n: 1,
    title: 'Choose Stop mode',
    desc: 'In the sidebar, set both Source Location and Target Location to Stop (not Address) for a node-based search.',
  },
  {
    n: 2,
    title: 'Select a text box',
    desc: 'Click the Source Location or Target Location field. The box gets a blue outline — that is the field your next map click will fill.',
  },
  {
    n: 3,
    title: 'Pick a stop on the map',
    desc: 'Zoom in until blue agency stops appear, then click a stop. It is saved to the highlighted field and shown as a green (origin) or red (destination) dot.',
  },
  {
    n: 4,
    title: 'Set the other endpoint',
    desc: 'Click the other text box so its outline turns blue, then click another stop on the map.',
  },
  {
    n: 5,
    title: 'Find a route',
    desc: 'Press Find Route in the sidebar. The path appears on the map; transfer stops are white dots.',
  },
];
