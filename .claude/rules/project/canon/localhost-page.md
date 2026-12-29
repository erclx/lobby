---
description: Film the localhost page of Lobby, and drive it for a UI review
---

# Localhost page standards

## Filming it

- Film from a fresh server, since the list keeps earlier changes.
- Wait about 9 seconds before the first step, and keep `"push": false`.
- Film on your own machine and never in CI, since Microsoft's license allows no hosting.
- Show made-up projects alone in any film, picture, or page.

## Driving the page

- As the UI reviewer, run `canon:review-ui` on localhost each time. A film settles no box.
- Drive a page once, top to bottom. The builder restarts it before each pass, and pushes nothing during one.
- Count what VS Code draws as a reading and never a finding, such as its `html` tag, a section's header, and the size of the `+`.
