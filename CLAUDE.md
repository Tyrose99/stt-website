## Project info
- Client / Business name: Set The Tone Lacrosse (STT)
- Folder: ~/Websites/stt-website
- GitHub repo: https://github.com/Tyrose99/stt-website
- Live Vercel URL: https://stt-website-livid.vercel.app
- Custom domain: -
- Plan: -
- Status: -
- Date started: 2026-12-01


# Website Build Rules (read before every task)

I'm Justin. I don't code. I paste prompts and you do all the work: build, test, commit, push. Explain what you did in short, plain language at the end of every task.

## Stack (always the same)
- GitHub: one repo per client website. Always commit and push to main when a task is done.
- Vercel: the repo is connected to Vercel with Application Preset "Other" and auto-deploys on every push to main. No build step.
- Plain static site: index.html, styles.css, script.js, and an assets/ folder (img, video, frames). No frameworks unless I ask.
- Use absolute paths (/assets/...) for all files.

## Golden rules
- Only change what I ask for. When I say "don't touch anything else," change nothing else: not layout, colors, images, logos, text, or animations.
- Never invent testimonials, stats, client names, reviews, or prices. Use only information I give you. If something is missing, ask.
- Never commit passwords, API keys, or tokens. Private pages (like dashboards) must require login.
- Keep the client's logos and photos exactly as provided. Optimize them but never alter their look.

## Design standards
- Mobile first. Most visitors are on phones.
- Colors are CSS variables in :root. Use the client's brand palette: about 60% base, 30% secondary, 10% accent. Accent goes only on the most important thing (main headline word and call-to-action button).
- Body text must be readable (WCAG AA contrast). Never small accent-colored text on dark backgrounds.
- Fonts from Google Fonts. Bold, distinctive headline font plus a clean body font.
- Every site gets: favicon and apple-touch-icon from the logo, page title, meta description, Open Graph image, alt text on all images, and a reduced-motion fallback for animations.

## Media handling
- Images: convert to WebP, max about 1400px wide, keep PNG for logos that need transparency.
- Logo wordmarks: if I ask for text to match the logo, cut the wordmark from the logo image with a transparent background instead of guessing a font.
- Videos: convert anything that isn't H.264 MP4 (MOV, HEVC, files with no extension) to H.264 MP4 with faststart. Background and loop videos: muted, loop, playsinline, lazy-loaded, with a poster frame, ideally under 5 MB.
- Scroll-driven animations (like a logo that spins or shatters as you scroll): extract every 2nd frame of the video to WebP in assets/frames, draw them on a fixed canvas scrubbed by scroll position, fade the canvas edges into the page background so no box shows, and match the page background exactly to the video's background color.
- Flip cards: tap/click to flip, video on the back plays only while flipped, keyboard accessible.
- GitHub rejects files over 100 MB. Delete raw source videos from the repo after extracting what the site needs.

## Before every push (required)
1. Run the site locally and take screenshots with Playwright at phone size (390x844) and desktop size (1440x900), at several scroll positions.
2. Check: no horizontal scrolling on phones, no console errors, no visible box around videos, all text readable, nothing moved that I didn't ask to move.
3. Fix problems, then commit with a clear message and push to main.
4. Stop the local server by its port (kill $(lsof -t -i:PORT)), never with pkill -f.

## After every task, tell me
- What changed, in 2-4 plain sentences
- To refresh the Vercel link in about a minute to see it live
- Anything I need to do (upload a file, give access, connect a domain)

## New site kickoff
When I say "new site," ask me these before building:
business name, what they do, who their customers are, services, brand colors (or a vibe), logo and photos/videos, Instagram and contact method, whether prices show (default: no, "DM/contact for pricing"), and the domain if they have one.
