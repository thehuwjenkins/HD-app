// The option list. The order form, price table and running total all read this. No price = "We'll quote".
export default [
  {group: 'Speaker screen', hint: 'choose one', items: [
    {id: 'oComfort', name: 'Comfort monitor (non-touch)', text: "Built-in screen for the speaker's slides, notes or a timer", price: 300, screen: true},
    {id: 'oTouch', name: 'Multi-touch presenter monitor', text: 'The touchscreen version of the comfort monitor', price: 450, screen: true}]},
  {group: 'Microphones', items: [
    {id: 'oMicIn', name: 'Built-in microphone inputs', text: 'Microphone connections in the lectern', price: 125},
    {id: 'oGoose', name: 'Two gooseneck microphones', text: 'A pair. Built-in inputs are a separate option', price: 495}]},
  {group: 'Finish', items: [
    {id: 'oBrand', name: 'Custom branding', text: 'Your logo or a branded finish on the cabinet', price: 399},
    {id: 'oSteel', name: 'Brushed steel finish', text: 'Stainless steel in place of black'}]},
  {group: 'Built-in extras', items: [
    {id: 'oShelf', name: 'Pull-out laptop shelf', text: "Keeps the speaker's laptop out of sight"},
    {id: 'oKramer', name: 'Kramer CAT6 converters', text: 'Video and signal over one network cable for long runs'},
    {id: 'oPlayer', name: 'Built-in media player', text: 'Runs the front screen without a laptop'}]},
  {group: 'Transport', items: [
    {id: 'oPadded', name: 'Padded case', text: 'Padded protection for moving and storage', price: 280},
    {id: 'oFlight', name: 'Flight case', text: 'Road case for transport and storage', price: 995}]}
];
