# Navigation redesign: design

Date: 2026-12-27. Status: partly replaced. The user dropped the corner buttons on 2026-12-27 and went back to the original tab bar, and the pages now slide by its order, or fade to and from the Map (see "Navigation redesign" in `PROJECT_BRIEF.md`). The font went back to Inter the same day. The titles and chat order still stand. Plan: `docs/superpowers/plans/2026-12-27-navigation-redesign.md`.
Binding sources: `PROJECT_BRIEF.md` and `DATABASE_SQL.md`. This document replaces the brief's tab bar, map logo and "Everyone pinned" entries once it is built.

## 1. Why

First step of the UI/UX redesign. The user wants the bottom navigation bar gone and separate round glass buttons in the screen corners, after a reference picture (a music player with one button in each bottom corner). The map gets more of the screen.

## 2. Goals, non-goals, anti-goals

**Goals**
- No navigation bar. Five round glass buttons: Nodes, Settings, Message, Map, Connect.
- The current page's button is not shown. Buttons fade in and out.
- Pages slide left or right as if they sit side by side with the map in the middle.
- The page title sits at the top middle. No "TRACK.ME" on any page.
- The conversation with the newest message is first in the chat list.
- The whole app uses Lexend in place of Inter.

**Non-goals**
- The subway look (tiles, bands, badges, arrows), or new colours. Those are later steps.
- Restyling the map's own buttons (legend, log, centre, emergency). They keep their look and their places (moved 4 px inwards, to line up with the new buttons).
- Any change to the database, sync, Bluetooth, SOS, "Are you OK?" or signal-loss logic.
- New packages.

**Anti-goals** (a failure even if it looks right)
- The emergency button being harder to see or reach than today.
- The map stuttering while panned because of the glass.
- A button that is fading out still taking a tap.

## 3. Buttons

| Button | Place | Hidden on |
|---|---|---|
| Nodes | top left | Nodes, open chat |
| Settings | top right | Settings |
| Message | bottom left | Chat list, open chat |
| + (new message) | bottom left, in Message's place | everywhere except the chat list; also when no device is paired |
| Map | bottom middle | Map, open chat |
| Connect | bottom right | Connect, open chat |

- 56 px circles, 16 px from the sides. The glass is the old bar's: same blur, sheen, bright rim and soft shadow, lighter over the map than over the pages. Map is glass too, no longer solid blue. Icons are 26 px in the dark text colour.
- Message keeps the blue unread dot.
- A hidden button leaves its place empty. The others don't move.
- While the keyboard is open, the bottom buttons are hidden. Nodes and Settings stay.
- The top warning bars push the buttons down with the page, so they never overlap.

## 4. Page layout

```
MAP                         CHAT LIST                   OPEN CHAT
(Nodes)   Map  (Settings)   (Nodes)  Chat  (Settings)   <  (o) Name     (Settings)
                            conversations                  messages
(list)          (centre)
(bell)          (SOS)
(Message)      (Connect)    ( + )    (Map)  (Connect)   text box
```

- **Title:** Lexend Bold, 22 px, slightly tight, centred level with the top buttons. It sits in a fixed cream strip; the page scrolls below it.
- **Map:** the title "Map" with a white outline replaces the round logo. The mark stays as the app icon.
- **Open chat:** Back, the avatar and the name stay on the left, level with Settings. A long name is cut with "…" before it reaches Settings.
- Text that says "Connect tab", "Map tab" and so on becomes "Connect page", "Map page".

- **Font:** Lexend (free, SIL Open Font License), weights 400 to 800, everywhere Inter is used now. The user asked for the font in a photo of a travel app. That font could not be identified, and Lexend was the closest of 16 free fonts compared with it: wide, round, with the same single-storey "a". Its "t" differs: the photo's has a curved foot. Node labels drawn on the map keep the map's own Noto Sans.

## 5. Motion

**Buttons** fade over 200 ms: no slide or scale as they come and go. Message and + cross-fade in the same place. The map's four buttons fade the same way when a card opens or closes. The small press-down effect while a button is held stays.

**Pages** slide the full width over 250 ms, title included. The buttons stay fixed.

| Going to | From | The pages move |
|---|---|---|
| Connect or Settings | any page | left |
| Nodes or Chat | any page | right |
| Map | Nodes or Chat | left |
| Map | Connect or Settings | right |

- The rule follows the destination, so Connect to Settings and Settings to Connect both move left, and Nodes to Chat and Chat to Nodes both move right.
- The same rule applies however the page is opened: a button, Android's back button, a notification or a tap on a node.
- Opening a chat from the list keeps today's animation.
- With Android's "reduce motion" setting on, buttons and pages change instantly.
- The slide runs in development builds too. If it is too slow there, it is turned off in development only and stays on in release builds.

## 6. Chat list order

Newest message first, "Everyone" included; it is no longer pinned (this changes the 2026-12-19 decision). Sent messages count as well as received ones. "Everyone" with no messages is last. Inside an open chat nothing changes: the newest message is at the bottom.

## 7. Approaches

1. **One set of buttons above all the pages (chosen).** The buttons are drawn once, where the bar is drawn now. They stay still while pages slide, and the glass blurs the pages behind it.
2. **Buttons inside each page.** Rejected: they would slide with the page, and the glass would be part of what it blurs.
3. **The navigator's built-in "shift" animation for the pages.** Rejected: it moves only 50 px with a fade, and it follows tab order, so it can't give the two same-side cases in section 5. The navigator accepts a custom slide, which can.

The user described the layout and motion directly. Approach 1 is Claude's call.

## 8. Risks to check on the phones

- Android blur may flicker while its opacity changes. Fallback: fade only the icon, sheen and rim, and switch the blur on or off at the end.
- Four or five small blurs instead of one large one may slow the map.
- The map is a live texture, so sliding it may stutter, more in a development build than in release.

- Lexend is wider than Inter, so some text may wrap or be cut off, most likely in buttons, node cards, the top bars and the SOS and alert boxes.
- The new font needs one native rebuild.

## 9. Calls made by Claude, for the user to check

- "Map" replaces the logo on the map (the user asked for titles at the top middle and no Track.Me).
- Settings is hidden on the Settings page ("same for all" was taken to win over "always show at every page").
- Only Settings shows in an open chat, because the text box fills the bottom and Back is at the top left.
- Lexend as the stand-in for the font in the photo.
- Sizes and times: 56 px, 22 px, 200 ms, 250 ms.

## 10. Done when

On a real phone: every page is reachable, each button and page moves as in sections 3 and 5, the newest conversation is first, the map pans smoothly, the emergency button works as before, and no text is cut off in Lexend. `yarn typecheck` and `node --test tests/*.test.ts` pass.
