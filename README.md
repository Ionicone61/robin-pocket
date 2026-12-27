# Robin

**A pocket helper for when something goes wrong away from home.** Robin is a small web app you install on your phone. It keeps working with no signal, and it can talk to a [Meshtastic](https://meshtastic.org) radio over Bluetooth.

> [!NOTE]
> **Robin is a work in progress.** It has been tried by one household with two radios. Things will change, and some will break.
> Ideas, questions and test results are welcome in [Discussions](../../discussions).

> [!WARNING]
> **Robin doesn't replace 911.** If someone is hurt and your phone has any signal, call.
> **SOS over the radio is experimental and may not get through.** Test it with your own people before you count on it.

## What it does
- **Hold for SOS:** screen flash, vibration, optional flashlight and siren, and a text with your location ready to send. You tap send.
- **Mark this spot / Lead me back:** an arrow and a distance to where you parked or camped.
- **Emergency cards:** medical alert, contacts, water shutoff and breaker, with a sitter mode.
- **Checklists** for storms, power cuts and breakdowns.
- **Check my phone:** a few guided questions about your phone's safety settings, with the fix for each problem, and calm steps for a lost phone, a scam, a hacked account or a phone acting strangely. Robin asks; it can't look inside your phone. The iPhone questions haven't been tried on an iPhone yet.
- **Tools:** live GPS dashboard, track recording with GPX export, and a photo cleaner that removes the location from pictures.
- **With a Meshtastic radio:** one-tap check-ins, chat, an arrow to the other person's last position, and an SOS that repeats until someone answers.

## Set it up
Open **[Robin](https://ionicone61.github.io/robin-pocket/)** in Chrome, then ⋮ → **Add to Home screen** → **Install**. Tap **Set up my details** and fill in what you want. You can change it later under **ICE CARDS → Edit my details**.

**Your details stay on your phone.** There's no account and no server. Moving phones? Save a backup in the old one and load it in the new one. The backup file isn't locked, so keep it somewhere safe.

## What you need
- **Any recent phone** for the cards, checklists, SOS text and GPS tools.
- **Chrome on Android** for the radio. iPhone browsers can't use Bluetooth this way.
- **A way to hear an SOS.** A locked phone may not sound the alarm until Robin is opened. Keep Robin on screen while you're listening for one, or keep the radio with you with its buzzer on (Meshtastic app, External Notification). The buzzer works even when the phone is asleep.
- **Radios on the same region, preset and private channel.** Set those in the Meshtastic app; Robin never changes radio settings. On a public channel, strangers can read your SOS and check-ins, and Robin warns you.
- It's made for the **United States**: it uses 911 and US Poison Control.

## For tinkerers
Everything is one HTML page with no dependencies: `robin-pocket.html`.

```
python3 -I tools/csp_hash.py      # after every edit: updates the page's security hashes
python3 -I tools/build_app.py     # builds the installable app into app/
python3 -I tests/run_tests.py     # needs Chromium
python3 -I tests/app_test.py      # opens the app with the server cut off
```
Serve `app/robin` over HTTPS. Browsers need that for installing, GPS and Bluetooth.

The tests run Robin against a pretend radio that speaks the real protocol. That finds a lot, but it isn't the same as two radios in the woods.

## Credits
Made by [Ionicone61](https://github.com/Ionicone61) with Claude Code. Robin is an original character. This project isn't affiliated with Meshtastic. [MIT license](LICENSE).
