# Working in this repo without waiting

In one week of agent sessions here, 1 hour 40 minutes went to commands that sleep before they look.

- Never use a fixed `sleep` to wait for something. `node scripts/wait-for.mjs` returns as soon as it is ready:
  - a server or the app's debug port: `node scripts/wait-for.mjs http://localhost:3000`
  - a finished file: `node scripts/wait-for.mjs out/video.mp4`
  - a line in a log: `node scripts/wait-for.mjs --fail "rror" build.log~"^EXIT"`
  - a process that ends: `node scripts/wait-for.mjs pid:1234`
  - give a longer limit than 120 seconds with `--timeout`, and name several things to wait for all of them.
- If your tool tells you when a background command ends, end your turn or do other work. Don't sleep and read its output.
- When the page needs time after its server answers, wait for the element you need, not for seconds.
- Search in a named folder. `find` over the home folder or `/private/tmp` took 11 seconds on average.
