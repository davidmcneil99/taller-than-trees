import { runSheet } from './sheet.js';
const canvas = document.getElementById('game');
const params = new URLSearchParams(location.search);
const note = document.getElementById('note');
// If the 3D engine cannot be fetched, or the browser will not give this page WebGL, say so plainly.
function fail(err) {
  if (window.console) console.error(err);
  const noGL = /webgl|context/i.test(String((err && err.message) || err));
  note.hidden = false; note.className = 'failed';
  note.innerHTML = '<div><b>Taller Than Trees could not start.</b><br>' + (noGL
    ? 'It draws in 3D and needs WebGL, which this browser or device is not providing. Updating the browser, or opening the page in another one, usually fixes it.'
    : 'This browser is too old to run it, or part of the game did not arrive. Update the browser (on an iPhone, update iOS), check the connection and open the page again.') + '</div>';
}
if (params.has('sheet')) { note.hidden = true; runSheet(canvas, params); }
else import('./game.js').then((m) => { m.boot(canvas, params); note.hidden = true; }).catch(fail);
