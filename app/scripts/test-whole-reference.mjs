import assert from 'node:assert/strict';
import {hasReference} from '../src/core/bible/hasReference.js';
for (const [text, ref, match] of [
  ['How does 1 John 4:8 relate?', 'John 4:8', false],
  ['Compare II John 1:1', 'John 1:1', false],
  ['John 3:16?', 'John 3:1', false],
  ['John 3:1?', 'John 3:1', true],
  ['(1 John 4:8).', '1 John 4:8', true],
  ['1 John 4:8 and john 4:8', 'John 4:8', true],
  ['Read 1 John 4:8 again', '1 John 4:8', true],
  ['Mark 12:29 and John 3:16', 'John 3:1', false],
  ['Compare (Deuteronomy 6:4).', 'Deuteronomy 6:4', true],
]) assert.equal(hasReference(text,ref),match,text);
console.log('Whole reference checks passed.');
