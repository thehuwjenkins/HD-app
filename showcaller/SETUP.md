# Show Caller: setting up at the theatre (Windows laptop + X32)

Do Stage 1 at home, where you have internet. Stages 2–8 are at the theatre, in order.

## What you need
- The Windows laptop and its charger
- A network cable (to go from the laptop to the router that is plugged into the X32)
- A USB cable (USB-B "printer" type) from the X32's USB card to the laptop
- Internet for the laptop at the theatre: venue Wi-Fi or your phone's hotspot (speech recognition needs it)
- The script

---

## Stage 1: At home, before the theatre (about 20 minutes)
1. **Install Node.js.** Go to nodejs.org, download the **LTS** version, run it, and click Next until it finishes.
2. **Install Google Chrome**, if the laptop doesn't already have it.
3. **Install the X32 USB driver.** On behringer.com, search for "X-USB driver" (under X32 downloads), install it, and restart the laptop.
4. **Download Show Caller.**
   - Go to github.com/thehuwjenkins/HD-app and sign in.
   - Change the branch dropdown (it says *main*) to **claude/youthful-gauss-mnt07r**.
   - Click the green **Code** button, then **Download ZIP**.
   - Right-click the ZIP, choose **Extract All**, and extract it to the Desktop.
5. **Try it.**
   - Open the extracted folder, then **showcaller**, and double-click **Start Show Caller**.
   - A black window opens, then Chrome opens on the Show Caller page.
   - If Windows asks about the firewall, tick **both** Private and Public and click **Allow**.
   - If Windows says "Windows protected your PC", click **More info**, then **Run anyway**.
6. **Put the script in.**
   - Click the **Script** tab and paste the marked-up script into the big box.
   - Paste the marked-up version, if you're sending me the script to mark up.
   - It saves by itself on this laptop.

To close Show Caller, close the black window. To start it again, double-click **Start Show Caller**.

---

## Stage 2: Plug in (at the theatre, in this order)
1. **Desk on.** Power up the X32 as normal.
2. **Leave the router where it is**, plugged into the X32's **Remote** network socket. Your iPad keeps working as it does now.
3. **Laptop to router.** Run the network cable from the laptop to one of the router's spare **LAN** sockets. These are usually numbered 1–4. Don't use the one marked WAN or Internet.
4. **Laptop to the internet.** Connect the laptop's **Wi-Fi** to the venue Wi-Fi or your phone's hotspot. This is only for the speech recognition.
5. **USB.** Run the USB cable from the **USB card on the back of the X32** to the laptop. This carries the actors' voices to the laptop, so it can hear them. Mutes and scenes don't go over USB: they go over the network cable.
6. **Power.** Plug the laptop's charger in, so it doesn't sleep or run out mid-show.

## Stage 3: Find the desk's IP address
On the X32, press **Setup** and go to the **Network** tab. Write down the **IP address**, for example `192.168.1.40`.

## Stage 4: Laptop network setting (once only)
This makes the laptop talk to the desk over the cable but use the Wi-Fi for internet. Without it, Windows may try to get internet through the desk's router and speech recognition stops.

1. Open Windows **Settings**, then **Network & internet**, then **Ethernet**.
2. Next to **IP assignment**, click **Edit**, choose **Manual**, and turn **IPv4** on.
3. **IP address:** the desk's address with the last number changed to **250**. If the desk is `192.168.1.40`, type `192.168.1.250`.
4. **Subnet mask** (or prefix length): `255.255.255.0` (or `24`).
5. **Gateway and DNS:** leave **empty**. Click **Save**.

## Stage 5: Send the actors' voices to the laptop
The laptop listens to the main mix through the X32's USB card. Menu names can differ slightly between firmware versions; the test in Stage 8 tells you whether it's working.

1. On the X32, press **Routing** and open the **Card Out** page.
2. Find which outputs carry **Main L/R**:
   - Check the output routing page (**Out 1–16**).
   - Set the first block of the card (**Card 1–8**) to the block of outputs that includes Main L/R.
   - Windows hears card channels **1 and 2**, so Main L/R must land on those. If that isn't possible without changing outputs the PA uses, use Plan B below.
3. **Stop scene changes undoing this.** In **Scene**, go to **Safes** and tick **Routing**. Otherwise every GO could put the old routing back.

**Plan B: a microphone instead.**
- Plug a USB microphone into the laptop and put it near the front of the stage, away from the speakers.
- It works, but it hears more audience, music and echo, so it's less reliable.

## Stage 6: Tell the laptop which sound to listen to
1. **Windows:** Settings, then **System**, then **Sound**. Under **Input**, choose the **X-USB** device (or your USB mic).
2. **Check it:** while someone talks into a radio mic, the **Input volume** bar on that page should move. No movement means Stage 5 isn't right yet.
3. **Chrome:** go to `chrome://settings/content/microphone` and choose the same device from the dropdown at the top.

## Stage 7: Settings in Show Caller
1. Double-click **Start Show Caller**.
2. In the Script tab, under **Desk**, type the desk's IP address from Stage 3 and press **Connect**. The top right turns **green** with the desk's name.
3. Under **[GO] cues recall**:
   - Choose **Scenes**.
   - Set **The first [GO] recalls number** to the desk scene that should load at the first scene change.
   - Each GO after that loads the next scene number.
   - If your scenes on the desk are not in order, tell me and I'll put the exact scene numbers into the script.
4. Leave **Unmutes** ticked and set the language to **English (UK)**.
5. Fix anything listed in **red** under the script.

## Stage 8: Test (in this order)
1. **Desk talks to the laptop:** the top right is green and shows the desk's name.
2. **Mute and unmute work:**
   - In the Show tab, click **Live** (top right).
   - Under Quick mutes, press **Unmute**, then **Mute**, for each offstage mic.
   - Check the channel's mute button changes on the desk and on your iPad.
   - Click **Rehearsal** again when you're done.
3. **Cues fire in the right places:**
   - Still in Rehearsal, type the first few lines of the script into "Type a line to test" and press Enter after each.
   - The green highlight should follow, and the log should show each cue as you pass it.
   - Rehearsal sends nothing to the desk.
4. **Listening works:**
   - Click **Start listening**. Chrome asks to use the microphone: click **Allow**.
   - Have someone read a page of the script into a radio mic. The green highlight should follow them.
   - If it drifts, click the word they're on to put it back.
5. **GO works:** with nobody on stage, click **Live**, then click the first **GO** cue in the script. Check the desk loads the right scene.
6. **Things survive a GO:** after that GO, talk into a radio mic and check the Windows input bar from Stage 6 still moves. If it doesn't, the scene recall undid the routing (see Stage 5, step 3).
7. **Full run in Rehearsal:** do a run-through in **Rehearsal** with listening on, and watch the log. When cues land where you want them, use **Live** for the next run.

## During the show
- **Space:** fire the next cue by hand.
- **Esc:** hold all automatic cues (press again to resume).
- **Click a word:** put the place back if it gets lost.
- **L:** start or stop listening.
- **Keep your hand on the desk:** Show Caller is an assistant, not a replacement for the operator.

## If something doesn't work
| Problem | Try |
|---|---|
| Top right never goes green | Check the IP in Stage 3 and Stage 4 (first three numbers must match the desk). Check the cable is in a LAN socket on the router. |
| "Microphone blocked" | Click the padlock left of the address bar in Chrome, set Microphone to Allow, reload. |
| "No internet" when listening | The Wi-Fi or hotspot has dropped, or Stage 4 was skipped. Fire cues with Space meanwhile. |
| Highlight doesn't move | Check the Windows input bar moves (Stage 6). Try a USB mic near the stage (Plan B). |
| A cue fired too early or late | Move its [bracket] line up or down in the script. |
| Black window says "Node.js is not installed" | Do Stage 1, step 1. |
