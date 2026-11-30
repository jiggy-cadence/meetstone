# Community post draft (Jiggy sends AFTER submitting to forum t/520)

The contest needs the announcement on Bluesky, Reddit (r/tari), Medium or YouTube.
X does not count. Post ONE announcement per submission; this short text is for the
Tari Discord (#development or projects) and as the Bluesky / r/tari version.
Replace `<MEDIUM_URL>` after publishing the article, or drop that line.

---

I built MeetStone for the November build contest: a Tari Ootle template that counts who showed up to a meeting without keeping a list of who they were.

An organizer mints one-time claim tickets. Each ticket can be claimed once and counted once (a nullifier rejects a second attendance). The public result is a number.

It is an MVP with real limits. The template is Rust with 8 passing engine tests. The demo is a simulation with no wallet. The in-person tap ceremony is not built. In the template, claim takes the ticket secret as a plain argument, and access is allow-all. The threat model lists all of it.

Try it, no wallet: https://jiggy-cadence.github.io/meetstone/
Code (MIT): https://github.com/jiggy-cadence/meetstone
Write-up: <MEDIUM_URL>

If you run a DAO, club or meetup and have thought about attendance without sign-in sheets, I would like to hear what would make this usable. Template feedback from Ootle devs is very welcome too, especially on how to avoid revealing the ticket secret at claim.

#Tari #Ootle
