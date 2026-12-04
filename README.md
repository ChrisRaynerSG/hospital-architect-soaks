# Hospital Architect soaks

How Hospital Architect's simulated reference hospital fares from version to version, published at
https://chrisraynersg.github.io/hospital-architect-soaks/.

Hospital Architect is a hospital management game with a simulated body for every patient. A balance soak runs a fixed
reference hospital headless for a set number of game days on fixed random seeds, so each version of the game can be
compared with the last on the same days of patients. This site shows every standard soak
(the same hospital, 10 days, seeds 1 and 2) on one page:

- **What moved** in the newest version, for better and worse.
- **Day by day:** a graph of any measure, for up to six versions at once.
- **Side by side:** every figure, version by version, with each change marked.

The figures are simulation results from development builds, not real hospital data.

This repository holds only the built site. It is written by `Tools/Workbench/soak_site.py` in the game's (private)
repository, which copies only each soak's version, date, staff and beds and its figures, never machine names, file paths or error
text, and checks the export for anything private before it is pushed.
