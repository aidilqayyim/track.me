// The help pages' text, and the search over it (user, 2026-12-28). Pure, so Node's test runner can load it.
// It says what the app does now: change it together with the app. Times and limits come from the code.
import type { IconName } from "@/components/ui/Icon";
import { EXPIRE_MS, SEND_GAP_MS } from "./chat/rules.ts";
import { OFFLINE_AREA } from "./offlineArea.ts";
import { DEFAULT_THRESHOLD, MAX_THRESHOLD, MIN_THRESHOLD } from "./signalLossSetting.ts";
import { COUNTDOWN_MS, DEFAULT_CHECK_MIN, MAX_CHECK_MIN, MIN_CHECK_MIN, MOVE_THRESHOLD_M } from "./sos/stillness.ts";

/** A paragraph in another colour (`Note`): a warning, an alert, or extra information. */
export type HelpNote = { tone: "warn" | "alert" | "info"; text: string };
/** `steps` are numbered, `text` isn't. */
export type HelpSection = { title?: string; steps?: string[]; text?: (string | HelpNote)[] };
export type HelpTopic = { id: string; title: string; icon: IconName; sections: HelpSection[] };

const minutes = (ms: number) => ms / 60_000;
const seconds = (ms: number) => ms / 1000;

export const HELP_TOPICS: HelpTopic[] = [
  {
    id: "getting-started",
    title: "Getting started",
    icon: "star",
    sections: [
      {
        title: "Before the hike",
        steps: [
          "Turn on your Heltec device.",
          "Open the Connect page, tap Scan and choose your device.",
          "Choose your role: Hiker or Base.",
          "Join the group's channel. The base shows a QR code on its Connect page, and each hiker scans it.",
          "While you still have internet, download the offline map in Settings.",
          "Wait outdoors until your device has a GPS position and your dot shows on the map.",
        ],
      },
      {
        title: "Hiker or Base?",
        text: [
          "Hiker: for everyone on the trail. The map has an emergency button, and the phone can ask if you're OK.",
          "Base: for the phone at the base station. It sounds the alarm when a hiker sends an SOS or goes silent.",
        ],
      },
    ],
  },
  {
    id: "connecting",
    title: "Connecting your device",
    icon: "bluetooth",
    sections: [
      {
        title: "Connect",
        steps: [
          "Close the Meshtastic app if it's connected to the device. Only one app can use the device at a time.",
          "On the Connect page, tap Scan and choose your device.",
          "If Android asks for a PIN, type the one on the device's screen.",
          "Choose Hiker or Base, then tap Confirm.",
        ],
      },
      {
        title: "If the connection drops",
        text: ["Track.Me reconnects by itself. The bar at the top says Reconnecting… until it's back."],
      },
      {
        title: "Change your role or start a new trip",
        text: ["Tap Forget device on the Connect page, then connect again. Messages and the Log then start empty."],
      },
    ],
  },
  {
    id: "channel",
    title: "Joining the channel",
    icon: "users",
    sections: [
      {
        text: ["Devices only see each other's positions and messages when they're on the same private channel."],
      },
      {
        title: "On the base",
        steps: [
          "Open the Connect page and find the Channel card.",
          "If it says the device uses the default public key, tap Make private channel.",
          "Show the QR code to the hikers.",
        ],
      },
      {
        title: "On a hiker's phone",
        steps: ["Open the Connect page and tap Scan channel QR.", "Point the camera at the base's QR code."],
      },
      {
        text: [{ tone: "info", text: "The device may restart after its channel changes. Track.Me reconnects by itself." }],
      },
    ],
  },
  {
    id: "map",
    title: "Map",
    icon: "map",
    sections: [
      {
        title: "Dots",
        text: [
          "Blue is you, green was heard recently, and grey has been silent for a while.",
          "On the base, a red dot is a hiker who has missed positions, lost signal or sent an SOS.",
          "Tap a dot to see its position, when it was last heard and its battery.",
        ],
      },
      {
        title: "Buttons",
        text: [
          "List: the legend, with every device. Tap one to go to it.",
          "Bell: the Log of alerts and SOS messages.",
          "Target: centres the map on you.",
          "Warning sign, hikers only: sends an SOS.",
        ],
      },
      {
        title: "Request position, base only",
        text: ["Tap a hiker's dot, then Request position, to ask that device where it is now."],
      },
    ],
  },
  {
    id: "nodes",
    title: "Nodes",
    icon: "nodes",
    sections: [
      {
        text: [
          "A node is one device in the group. The page lists every device yours has heard, with its battery, when it was last heard and its radio role.",
          "The radio role is how the device works in the network, and is usually Client. It isn't the same as Hiker or Base.",
          "The signal bars show how well your device received that node the last time. They're empty when it was only heard through other devices.",
          "Tap a node, then Show location on map, to find it.",
        ],
      },
    ],
  },
  {
    id: "messages",
    title: "Messages",
    icon: "chat",
    sections: [
      {
        text: [
          "Everyone goes to the whole group. To write to one person, tap the + button and choose them.",
          "Messages travel by radio, so they work without internet. Keep them short: there's room for about 200 letters.",
          `After sending one, wait ${seconds(SEND_GAP_MS)} seconds before the next.`,
        ],
      },
      {
        title: "Marks under your messages",
        text: [
          "Clock: waiting to be sent.",
          "One tick: sent by your device.",
          "Two ticks: delivered. In Everyone, at least one other device has it.",
          `Red !: not sent. A message that waits ${minutes(EXPIRE_MS)} minutes for your device also ends up here. Tap it to send it again.`,
        ],
      },
    ],
  },
  {
    id: "emergency",
    title: "Emergency and SOS",
    icon: "warning",
    sections: [
      {
        title: "Hiker: send an SOS",
        steps: [
          "Tap the warning sign on the map, then Send SOS.",
          "Your position goes to the base every 30 seconds.",
          "The red box on the map tells you when it reached the base, and when the base is coming.",
          "When you're safe, tap I'm safe to stop it.",
        ],
      },
      {
        title: "Base: when an SOS arrives",
        text: [
          "The siren sounds and a red box shows who needs help and where.",
          "Tap I'm coming to tell the hiker, and Show on map to see where they are.",
        ],
      },
      {
        title: "Good to know",
        text: [
          { tone: "alert", text: "An SOS goes by radio to your own base station only. It doesn't call the emergency services." },
          { tone: "warn", text: "It can't get through if no device is in range. Your phone keeps sending until you tap I'm safe." },
        ],
      },
    ],
  },
  {
    id: "are-you-ok",
    title: "Are you OK? check",
    icon: "heart",
    sections: [
      {
        text: [
          "For hikers. If you stay within about " +
            `${MOVE_THRESHOLD_M} metres for ${DEFAULT_CHECK_MIN} minutes, the phone sounds the siren and asks "Are you OK?".`,
          `Tap I'm OK within ${seconds(COUNTDOWN_MS)} seconds. With no answer, the phone sends an SOS to the base by itself.`,
          `In Settings you can change the time, from ${MIN_CHECK_MIN} to ${MAX_CHECK_MIN} minutes, or pause the check for an hour before a long rest.`,
          { tone: "warn", text: "It only works while your device is connected and has a GPS position." },
        ],
      },
    ],
  },
  {
    id: "signal-loss",
    title: "Signal-loss alert",
    icon: "unlinked",
    sections: [
      {
        text: [
          `For the base. When a hiker sends no position for ${DEFAULT_THRESHOLD} minutes, the siren sounds and the phone shows "Signal lost" with their last position.`,
          `Change the time in Settings, from ${MIN_THRESHOLD} to ${MAX_THRESHOLD} minutes.`,
          "The alert clears by itself when the hiker is heard again.",
          { tone: "warn", text: "Alerts are paused while the base isn't connected to its own device. The bar at the top says so." },
        ],
      },
      {
        title: "When a hiker is back",
        text: ["Switch their device off, then tap their dot and Stop watching, so it doesn't raise an alert."],
      },
    ],
  },
  {
    id: "offline-map",
    title: "Offline map",
    icon: "download",
    sections: [
      {
        steps: [
          "While you have internet, open Settings, then Offline map.",
          "Tap Download map and wait until it says Downloaded.",
        ],
      },
      {
        text: [
          `It covers ${OFFLINE_AREA.label}.`,
          { tone: "warn", text: "Outside that area the map can be empty without internet, but the dots still show." },
        ],
      },
    ],
  },
  {
    id: "sync",
    title: "Sync and internet",
    icon: "sync",
    sections: [
      {
        text: [
          "Positions, messages and alerts travel by radio, so the hike doesn't need internet.",
          "Internet is only used to save a copy online. Any phone in the group that has internet uploads what it has heard.",
          "Without internet, everything waits on the phone and uploads by itself later. Settings, then Sync, shows how many positions are waiting.",
        ],
      },
    ],
  },
  {
    id: "background",
    title: "Running in the background",
    icon: "phone",
    sections: [
      {
        text: [
          "Track.Me keeps running when you lock the phone or use another app. A notification shows while it does.",
          { tone: "warn", text: "Don't swipe Track.Me away from the recent apps. That stops it, and its alerts too." },
          {
            tone: "info",
            text: "Some phones, such as Vivo and Oppo, stop apps to save battery. In Settings, open Background and follow the note there.",
          },
        ],
      },
    ],
  },
];

/** Whether every word of the search is somewhere in the texts. An empty search matches. */
export function matches(search: string, texts: string[]): boolean {
  const all = texts.join(" ").toLowerCase();
  return search.toLowerCase().split(/\s+/).every((word) => all.includes(word));
}

/** The topics with the search words in their title or text. */
export function findTopics(search: string): HelpTopic[] {
  return HELP_TOPICS.filter((t) =>
    matches(search, [t.title, ...t.sections.flatMap((s) => [s.title ?? "", ...(s.steps ?? []), ...(s.text ?? []).map((p) => (typeof p === "string" ? p : p.text))])]),
  );
}
