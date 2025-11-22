"use strict";
// map.ts
Object.defineProperty(exports, "__esModule", { value: true });
exports.MAP_DESCRIPTIONS = exports.MAP_SIZE = void 0;
exports.MAP_SIZE = 4; // 4x4
exports.MAP_DESCRIPTIONS = [
    // y = 0      1         2         3
    ["dom", "drzewa", "skały", "woda"], // x = 0
    ["trawa", "pole", "bagna", "dom"], // x = 1
    ["woda", "woda", "drzewa", "pole"], // x = 2
    ["skały", "pole", "bagna", "pole"], // x = 3
];
