// Opcje formularzy: newsletter, kontakt, konto czytelnika oraz mapa dojazdu.
import type { BlockField } from "../blockFields";
import { RegistrationFieldsControl } from "../editors/RegistrationFieldsControl";

export const NEWSLETTER: readonly BlockField[] = [
  { type: "text", key: "title", label: "title", hint: "newsletterTextHint" },
  { type: "textarea", key: "description", label: "description", rows: 3 },
  { type: "text", key: "submitLabel", label: "buttonText" },
  {
    type: "select",
    key: "variant",
    label: "variant",
    segments: true,
    default: "card",
    tab: "style",
    options: [
      { value: "card", label: "framed" },
      { value: "inline", label: "flat" },
    ],
  },
];

export const CONTACT_FORM: readonly BlockField[] = [
  { type: "text", key: "title", label: "title" },
  { type: "textarea", key: "description", label: "description", rows: 3 },
  { type: "text", key: "submitLabel", label: "buttonText" },
  { type: "textarea", key: "successMessage", label: "successMessage", rows: 2 },
  { type: "switch", key: "showSubject", label: "askSubject", default: true, group: "formFields" },
  { type: "switch", key: "showPhone", label: "askPhone", default: false, group: "formFields" },
  {
    type: "switch",
    key: "requireConsent",
    label: "requireConsent",
    hint: "requireConsentHint",
    default: true,
    group: "formFields",
  },
];

export const MAP: readonly BlockField[] = [
  { type: "text", key: "label", label: "placeName" },
  {
    type: "number",
    key: "lat",
    label: "latitude",
    hint: "coordinatesHint",
    min: -90,
    max: 90,
    step: 0.001,
    precision: 6,
    default: 52.2297,
  },
  {
    type: "number",
    key: "lng",
    label: "longitude",
    min: -180,
    max: 180,
    step: 0.001,
    precision: 6,
    default: 21.0122,
  },
  { type: "number", key: "zoom", label: "zoom", min: 1, max: 18, default: 13 },
  {
    type: "number",
    key: "height",
    label: "height",
    min: 160,
    max: 800,
    default: 360,
    tab: "style",
  },
];

/** Zapis „0"/„1" i starsze klucze (`aliases`) czyta strona, więc czyta je też panel. */
const flag = (
  key: string,
  label: BlockField["label"],
  shown: boolean,
  aliases: readonly string[] = [],
): BlockField => ({ type: "switch", key, label, default: shown, aliases, group: "formFields" });

const texts: readonly BlockField[] = [
  { type: "text", key: "title_{lang}", label: "title" },
  { type: "text", key: "subtitle_{lang}", label: "subtitle" },
  { type: "text", key: "submitLabel_{lang}", label: "buttonText" },
];

const look: BlockField = {
  type: "select",
  key: "variant",
  label: "variant",
  segments: true,
  default: "card",
  tab: "style",
  options: [
    { value: "card", label: "card" },
    { value: "flat", label: "flat" },
    { value: "inline", label: "twoColumns" },
  ],
};

const address = (key: string, label: BlockField["label"]): BlockField => ({
  type: "link",
  key,
  label,
  hint: "defaultAddressHint",
  group: "relatedPages",
});

const showPassword = flag("showShowPassword", "showPasswordToggle", true);
const google = flag("showOAuthGoogle", "googleSignIn", true);
const signInLink = address("loginHref", "signInPage");

export const LOGIN_FORM: readonly BlockField[] = [
  ...texts,
  showPassword,
  flag("showForgot", "forgotLink", true),
  flag("showRegister", "registerLink", true),
  google,
  look,
  address("redirectTo", "afterSignIn"),
  address("registerHref", "registerPage"),
  address("forgotHref", "forgotPage"),
];

export const REGISTER_FORM: readonly BlockField[] = [
  ...texts,
  {
    type: "custom",
    key: "askedFields",
    label: "formFields",
    component: RegistrationFieldsControl,
    group: "formFields",
  },
  flag("showPasswordConfirm", "askPasswordTwice", false, ["showConfirmPassword"]),
  showPassword,
  flag("newsletterOptIn", "offerNewsletter", true, ["showNewsletterOptIn"]),
  flag("requireConsent", "requireConsent", true),
  {
    type: "textarea",
    key: "consentLabel_{lang}",
    label: "consentText",
    rows: 3,
    group: "formFields",
  },
  google,
  look,
  address("redirectTo", "afterRegister"),
  signInLink,
];

export const LOST_PASSWORD_FORM: readonly BlockField[] = [
  ...texts,
  look,
  address("redirectTo", "newPasswordPage"),
  signInLink,
];

export const RESET_PASSWORD_FORM: readonly BlockField[] = [
  ...texts,
  flag("showPasswordConfirm", "askPasswordTwice", true, ["showConfirmPassword"]),
  showPassword,
  {
    type: "number",
    key: "minLength",
    label: "passwordLength",
    min: 6,
    max: 128,
    default: 8,
    group: "formFields",
  },
  look,
  address("redirectTo", "afterReset"),
];

export const LOGIN_OUT: readonly BlockField[] = [
  { type: "switch", key: "showAvatar", label: "showPhoto", default: true },
  { ...signInLink, group: undefined },
];
