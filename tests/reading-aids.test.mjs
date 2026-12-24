import test from 'node:test';
import assert from 'node:assert/strict';
import {rulerPosition} from '../pdf-viewer-extension/reading-ruler.js';
import {matchingPaperPreset} from '../pdf-viewer-extension/reading-preferences.js';

test('ruler tracks the page and clamps to its bounds', () => {
  assert.equal(rulerPosition(150, 100, 200), .25);
  assert.equal(rulerPosition(50, 100, 200), 0);
  assert.equal(rulerPosition(400, 100, 200), 1);
  assert.equal(rulerPosition(100, 100, 0), 0);
});

test('paper preset matches all values including page wear', () => {
  const presets = {clean:[65,10,0,0,0,0], aged:[125,38,70,65,22,12]};
  assert.equal(matchingPaperPreset(presets.clean, presets), 'clean');
  assert.equal(matchingPaperPreset([125,38,70,65,22,0], presets), null);
  assert.equal(matchingPaperPreset([65,10,0], presets), null);
});
