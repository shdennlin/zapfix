#!/usr/bin/env node
import { main } from './index.js';

process.exitCode = main(process.argv.slice(2), {
  cwd: process.cwd(),
  out: (t) => console.log(t),
  err: (t) => console.error(t),
});
