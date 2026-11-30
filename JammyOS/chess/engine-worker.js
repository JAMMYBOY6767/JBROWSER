'use strict';
// Local packaged code only; compatible with MV3 script-src 'self'.
self.window=self;
importScripts('engine.js');
self.onmessage=event=>{const {state,level}=event.data;self.postMessage({move:self.ChessEngine.bestMove(state,level)})};
