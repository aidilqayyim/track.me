# Navigation Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task (subagents only if the user asks for them). Steps use checkbox (`- [ ]`) syntax for tracking.

> **Partly replaced (user, 2026-12-27):** the corner buttons (Tasks 1, 3 and 4) were dropped and the original tab bar is back, `src/components/TabBar.tsx`. The slide rules in Task 1 were replaced too: pages follow the bar's order, and fade to and from the Map. The font went back to Inter (Task 7). In Task 8, check the bar in place of the buttons, and Inter in place of Lexend.

**Goal:** Replace the bottom tab bar with five round glass buttons that fade, slide the pages by direction, move titles to the top middle, order the chat list newest first, and change the font to Lexend.

**Architecture:** Two pure, tested rule files (`src/lib/nav/buttons.ts`, `src/lib/nav/slide.ts`) decide what shows and which way pages move. `NavButtons` replaces `TabBar` in the root layout, above the `BlurTargetView`. The js-tabs navigator does the slide through its `sceneStyleInterpolator` and `transitionSpec` options.

**Tech Stack:** Expo + React Native (TypeScript), expo-router js-tabs, expo-blur, react-native-svg, React Native `Animated`. Tests: `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-27-navigation-redesign-design.md`. Section numbers (§) refer to it.

## Global Constraints

- Start only after the user says "go". Do not commit; the user asks for commits.
- Yarn classic only. No new packages. The font (Task 7) needs one native rebuild.
- Do not edit `src/context/*`, `src/lib/sos/*`, `src/lib/sync/*` or `src/lib/mesh/*`.
- Colours from `src/components/ui/theme.ts`; text through `src/components/ui/Text.tsx`.
- `yarn typecheck` and `node --test tests/*.test.ts` pass at the end of every task.

## Review Focus

1. A button that is fading out must not take taps.
2. The emergency button still shows for a hiker with no open SOS, and hides only while a card is open.
3. Navigation from outside the buttons (alerts, "Are you OK?", notifications, Android back) slides the right way.
4. The Message button always opens the list, never a chat left open earlier.

---

### Task 1: Rules for buttons and slide direction

**Files:**
- Create: `src/lib/nav/buttons.ts`, `src/lib/nav/slide.ts`
- Test: `tests/navButtons.test.ts`, `tests/navSlide.test.ts`

**Interfaces:**
- `type NavButton = "nodes" | "settings" | "message" | "new" | "map" | "connect"`
- `visibleButtons(pathname: string, o: { keyboard: boolean; paired: boolean }): Set<NavButton>`
- `type Page = "messages" | "nodes" | "index" | "pairing" | "settings"` (the route names, in tab order)
- `slideDirection(from: Page, to: Page): "left" | "right"`
- `slideFlip(fromIndex: number, toIndex: number): 1 | -1`

- [x] **Step 1: Write failing tests**
  - `visibleButtons`, paired and no keyboard: `/` → nodes, settings, message, connect; `/nodes` → settings, message, map, connect; `/messages` → nodes, settings, new, map, connect; `/messages/everyone` → settings; `/pairing` → nodes, settings, message, map; `/settings` → nodes, message, map, connect.
  - `/messages` unpaired → no `new` and no `message`.
  - Keyboard open on `/pairing` → nodes, settings.
  - `slideDirection`: all 20 pairs against the table in §5.
  - `slideFlip` is `-1` only for messages → nodes and settings → pairing, otherwise `1`.
- [x] **Step 2: Run the tests and see them fail.**
- [x] **Step 3: Implement**
  - Direction: to `pairing` or `settings` → left; to `messages` or `nodes` → right; to `index` → left from `messages` or `nodes`, otherwise right.
  - Flip: the navigator puts a higher-index page on the right, so by itself it moves left when `toIndex > fromIndex`. Return `-1` when that differs from `slideDirection`, and `1` when the indexes are equal.
- [x] **Step 4: Run the tests and typecheck.**

### Task 2: Chat list order

**Files:**
- Modify: `src/lib/chat/conversations.ts`, `src/app/messages/index.tsx` (top comment)
- Test: `tests/chatConversations.test.ts`

- [x] **Step 1: Change and add tests**
  - "a message from B and a reply to B…": expected keys become `["!0000000b", "!0000000c", "everyone"]`, and the last assertion reads `c[0]`.
  - New: "Everyone moves to the top when its message is the newest".
  - New: "Everyone sits below a person with a newer message".
- [x] **Step 2: Run and see them fail.**
- [x] **Step 3: Implement.** In `buildConversations`, sort every conversation by `last?.sent_at ?? ""`, newest first, returning 0 for equal times. Remove the code that pulls Everyone out. Update the file comments.
- [x] **Step 4: Run the tests and typecheck.** Check that nothing reads `conversations[0]` as Everyone (`grep -rn "conversations\[" src`).

### Task 3: Fade and glass building blocks

**Files:**
- Create: `src/components/ui/Fade.tsx`, `src/components/ui/GlassButton.tsx`, `src/components/ui/useReduceMotion.ts`

**Interfaces:**
- `useReduceMotion(): boolean`: the listener code now in `TabBar.tsx`.
- `Fade({ visible, style, className, children })`: opacity to 1 or 0 over `FADE_MS = 200` with the native driver; instant with reduce motion.
- `GlassButton({ icon, label, onPress, blurTarget, onMap, badge })`

- [x] **Step 1: `Fade`.** Start at the first `visible` value without animating. Keep children mounted until the fade-out finishes, then unmount them, so a hidden blur costs nothing. While `visible` is false set `pointerEvents="none"` and `importantForAccessibility="no-hide-descendants"`; otherwise use `box-none`. A change mid-fade continues from the current opacity.
- [x] **Step 2: `GlassButton`.** 56 px. Layers from the back: SVG shadow (`BarShadow` as a circle), a round `overflow: "hidden"` view holding the `BlurView`, the SVG sheen and rim (`GlassFace` as a circle), then the icon (26 px, `colors.ink`) in a `PressableScale` with `pressedScale={0.88}`.
  - Keep `GLASS_MAP` and `GLASS_PAGE`, their comments, `blurMethod="dimezisBlurViewSdk31Plus"` and the one-frame wait before the blur mounts.
  - Give each SVG gradient and filter its own id with `useId()`, with colons removed.
  - No Android `elevation` on the glass: it draws a dark patch through a see-through view.
- [x] **Step 3: Typecheck.**

### Task 4: NavButtons replaces TabBar

**Files:**
- Create: `src/components/NavButtons.tsx`
- Modify: `src/app/_layout.tsx`, `src/components/ui/layout.tsx`, `src/app/messages/index.tsx`
- Delete: `src/components/TabBar.tsx`, `src/components/tabBarShape.ts`, `tests/tabBarShape.test.ts` (kept in git history)

- [x] **Step 1: Layout values in `layout.tsx`.** `NAV_BUTTON = 56`, `NAV_MARGIN = 16`, `NAV_TOP_GAP = 12`. Replace `useTabBarBottom` and `useTabBarSpace` with `useNavBottom` (same `max(inset, 24)`) and `useNavSpace` (`useNavBottom() + NAV_BUTTON + 16`), and update every caller.
- [x] **Step 2: `NavButtons({ blurTarget })`.** Use `usePathname()`, the keyboard hook moved from `TabBar`, `useDevice().pairing` and `useChat().unreadTotal` with `visibleButtons`. One absolutely placed `Fade` per button; `message` and `new` share the bottom left. Root view: `pointerEvents="box-none"`, filling the area, `zIndex: 50`.
  - Labels for screen readers: Nodes, Settings, Messages (with the unread count), New message, Map, Connect.
- [x] **Step 3: Message opens the list.** Going to `/messages` must show the list even if a chat was left open under another page. Check what `router.navigate("/messages")` does in expo-router 58. If it returns to the open chat, set `popToTopOnBlur: true` on the `messages` tab, and check that opening a chat from a notification still works.
- [x] **Step 4: Move the + button.** Render `PersonPicker` and its open state in `NavButtons` (it is a `Modal`, so its place in the tree doesn't matter). Remove the old + button, `picking` and `PersonPicker` from `messages/index.tsx`.
- [x] **Step 5: Swap in `_layout.tsx`** and delete the old files. Leave `@react-native-masked-view/masked-view` in `package.json`; removing it is a separate decision.
- [x] **Step 6: Tests and typecheck.** `grep -rn "TabBar\|tabBarShape" src tests` finds only the navigator's own `tabBar` option.

### Task 5: Page slide

**Files:**
- Modify: `src/app/_layout.tsx`

> Built differently: `getState()` still held the old page during render, so the move is tracked in the navigator's `layout` option, by route name (`src/components/usePageSlide.tsx`).

- [x] **Step 1: Track the last move.** Pass `screenOptions` as a function. Read `navigation.getState().index`, and when it differs from the ref's `to`, set `{ from: ref.to, to: index }`. Repeating it with the same index changes nothing, so extra renders are safe. Confirm that `getState()` already holds the new index at that point; if not, take the index from the `tabBar` render prop's `state` instead.
- [x] **Step 2: The slide.** `sceneStyleInterpolator` returns `translateX` from `current.progress` with input `[-1, 0, 1]` and output `[-width * flip, 0, width * flip]`, where `flip = slideFlip(from, to)` and `width` comes from `useWindowDimensions()`. `transitionSpec`: timing, 250 ms, `Easing.out(Easing.cubic)`.
  - Leave `animation` unset: when it is set, the navigator ignores `transitionSpec` for deciding whether to animate.
  - With reduce motion, use `animation: "none"` and neither of the other two.
  - Keep `lazy: false`, `backBehavior="initialRoute"` and `tabBar={() => null}`.
- [x] **Step 3: Background.** Give the `BlurTargetView` the cream page colour, so no white shows at a page's edge as it slides.
- [x] **Step 4: Tests and typecheck.**

### Task 6: Titles, map and open chat

**Files:**
- Modify: `src/components/ui/layout.tsx`, `src/components/ui/Icon.tsx`, `src/app/index.tsx`, `src/app/messages/[id].tsx`, `src/app/messages/index.tsx`, `src/components/OfflineMapSection.tsx`

- [x] **Step 1: `Screen`.** Remove the brand line, the large title and the unused `right` prop. Add a fixed strip above the `ScrollView`: top inset + 12 + 56 + 12 px, `bg-page`, title centred on one line, side padding 84 px. Title style, shared with the map: `text-[22px] font-bold tracking-tight text-ink`, role `header`.
- [x] **Step 2: Map.** Replace the logo with the title "Map" using the existing `HALO` outline and `pointerEvents="none"`. Remove `Logo` from `Icon.tsx` if nothing else uses it. The message area stays at `insets.top + 80`.
- [x] **Step 3: Map buttons.** Wrap the two button columns in `Fade visible={!cardOpen}` in place of the `!cardOpen &&` condition. Keep the emergency button's own condition as it is.
- [x] **Step 4: Open chat.** Header `paddingTop: insets.top + 12`, row height 56, bottom padding 12, right padding 84.
- [x] **Step 5: Wording.** In text the user sees, "Connect tab" becomes "Connect page" (`index.tsx` twice, `messages/index.tsx` once) and "Map tab" becomes "Map page" (`OfflineMapSection.tsx`). Update comments that mention the tab bar.
- [x] **Step 6: Tests and typecheck.**

### Task 7: Lexend

**Files:**
- Create: `assets/fonts/Lexend_400Regular.ttf`, `Lexend_500Medium.ttf`, `Lexend_600SemiBold.ttf`, `Lexend_700Bold.ttf`, `Lexend_800ExtraBold.ttf`, `assets/fonts/Lexend-LICENSE.txt`
- Modify: `app.json` (the `expo-font` entry), `tailwind.config.js` (`fontFamily.sans`), `src/components/ui/Text.tsx` (comment)

- [x] **Step 1: Get the files.** One static file per weight, from the font's official release or the Google Fonts download, with its licence text. Check that each file reports the right weight.
- [x] **Step 2: Swap the name and paths** from Inter to Lexend. `grep -rn "Inter" src app.json tailwind.config.js` should then find no font use. Keep the Inter files until the user has accepted Lexend on the phone, then ask before deleting them.
- [x] **Step 3: Rebuild the development app** with `yarn android`, then run the tests and typecheck.

### Task 8: Phone check and documents

- [ ] **Step 1: Run on the phone** over USB with the user's usual run command. The user checks:
  1. Each page shows the buttons in §3, and they fade, with no flicker in the glass.
  2. Every slide in the §5 table, plus Android back and a tap on a node in Nodes.
  3. A fast double tap on a fading button does nothing extra.
  4. The + button opens the picker, and is absent when unpaired.
  5. Message opens the list after leaving an open chat through Settings.
  6. A new message moves its conversation to the top, "Everyone" included.
  7. The keyboard in Connect and in a chat: no button covers a text field.
  8. Warning bars visible: buttons and titles move down together.
  9. The map pans smoothly, and the legend, log, centre and emergency buttons work.
  10. "Reduce motion" on: everything changes instantly.
  11. No text is cut off or badly wrapped in Lexend: every page, the top bars, node cards, and the SOS, Signal lost and "Are you OK?" boxes (Settings has dev previews).
- [ ] **Step 2: Fix what the check finds.** For flicker or a slow slide, use the fallbacks in §5 and §8.
- [ ] **Step 3: Update `PROJECT_BRIEF.md`:** the font, tab bar, tab bar shape, motion and map button entries, "Everyone pinned", and the file table row for `_layout.tsx`. Update the memory note about the tab animation, since `ANIMATE_TABS` is gone.
- [ ] **Step 4: Report** the results, including anything not checked. Wait for the user before committing.
