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
    ? 'This version draws in 3D and needs WebGL, which this browser or device is not providing. Turning on hardware acceleration, or trying another browser, usually fixes it.'
    : 'This version downloads its 3D engine once when it opens, and that download did not arrive. Check the connection and open it again.') + '<br>The original 2D version of the game needs neither.</div>';
}
if (params.has('sheet')) { note.hidden = true; runSheet(canvas, params); }
else import('./game.js').then((m) => { m.boot(canvas, params); note.hidden = true; }).catch(fail);
