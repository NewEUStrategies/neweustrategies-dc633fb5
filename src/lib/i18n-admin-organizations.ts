// Słownik modułu organizacji członkowskich (PL/EN) - lista `/admin/organizations`
// i karta pojedynczej organizacji.
//
// PO CO POWSTAŁ. Oba widoki niosły `const tr = (lang) => (pl, en) => …` i po
// jednym `const L = tr(lang)` na komponent - 158 napisów istniejących wyłącznie
// w kodzie. Bramka parytetu PL/EN nie miała czego porównać, tłumacz nie miał
// czego otworzyć, a `L(…)` w review wygląda jak wywołanie tłumaczenia, więc dług
// nie rzucał się w oczy. Największe pojedyncze skupisko z ratchetu
// `check:i18n-hardcoded`.
import i18n from "./i18n";

const pl = {
  adminOrganizations: {
    saved: "Zapisano",
    saveConflict:
      "Ktoś inny zapisał tę organizację w międzyczasie. Odśwież kartę, żeby zobaczyć aktualne dane, i powtórz zmianę.",
    organizationDeleted: "Usunięto organizację",
    loading: "Wczytywanie...",
    organizationFound: "Nie znaleziono organizacji.",
    loadError: "Nie udało się wczytać organizacji.",
    seatsLoadError: "Nie udało się wczytać miejsc.",
    back: "Wróć",
    active: "aktywna",
    suspended: "wstrzymana",
    seatLimit: "limit miejsc",
    status: "Status",
    delete: "Usuń",
    saving: "Zapisywanie...",
    save: "Zapisz",
    general: "Ogólne",
    branding: "Marka",
    logos: "Logo",
    seats: "Miejsca",
    basics: "Podstawowe",
    name: "Nazwa organizacji",
    slugUrl: "Slug (URL)",
    sector: "Sektor",
    description: "Opis",
    contactLocation: "Kontakt i adres",
    email: "E-mail",
    website: "Strona www",
    city: "Miasto",
    country: "Kraj",
    internalNote: "Notatka wewnętrzna",
    membership: "Członkostwo",
    tier: "Warstwa",
    seatLimitLabel: "Limit miejsc",
    seatCountComesPaidTeam:
      "Liczba miejsc pochodzi z opłaconej subskrypcji Zespół - zmień ją w zakładce Miejsca.",
    changeSeatCountSeatsTab:
      "Liczbę miejsc zmieniasz w zakładce Miejsca - uprawnienia dopasują się od razu.",
    crmCompany: "Firma w CRM",
    organisationLinkedSalesRecordLeads:
      "Organizacja jest połączona z kartoteką sprzedażową - leady, notatki i kupony B2B widzą wspólną firmę.",
    openCompanyRecord: "Otwórz kartę firmy",
    crmRecordLinkCreatedAutomatically:
      "Link do kartoteki CRM powstanie automatycznie przy najbliższym zapisie organizacji.",
    brandColors: "Kolory marki",
    primary: "Primary (główny)",
    accent: "Accent (akcent)",
    inkText: "Ink (tekst)",
    brandPreview: "Podgląd marki",
    accentButton: "Przycisk akcent",
    outline: "Kontur",
    brandHeading: "Nagłówek marki",
    bodyCopyInkLightSurface: "Treść w kolorze Ink na jasnym tle.",
    horizontalLightTheme: "Poziome - jasny motyw",
    lightBackgroundsUsuallyDarkLogo: "Na jasnym tle; zwykle ciemne logo.",
    horizontalDarkTheme: "Poziome - ciemny motyw",
    darkBackgroundsUsuallyLightLogo: "Na ciemnym tle; zwykle jasne logo.",
    verticalLightTheme: "Pionowe - jasny motyw",
    squareStackedLogoLightBg: "Kwadratowe / stackowane logo na jasnym tle.",
    verticalDarkTheme: "Pionowe - ciemny motyw",
    squareStackedLogoDarkBg: "Kwadratowe / stackowane logo na ciemnym tle.",
    previewBackgrounds: "Podgląd na tłach",
    seeHowLogoLooksWhite:
      "Zobacz jak wygląda logo na białym, ciemnym oraz w kolorach marki - upewnij się, że wersje light/dark są dobrane poprawnie.",
    white: "Białe tło",
    dark: "Ciemne tło",
    primaryShort: "Primary",
    accentShort: "Accent",
    whiteVertical: "Białe - pionowe",
    darkVertical: "Ciemne - pionowe",
    brandGradient: "Gradient marki",
    greySurface: "Szara powierzchnia",
    favicon: "Favicon",
    squareIcon32512px: "Kwadratowa ikona (32-512px)",
    usedEmailsExports: "Używane w emailach i eksporcie.",
    seatLimitUpdated: "Limit miejsc: {{limit}} (zawieszone: {{suspended}})",
    seatDecreaseScheduled:
      "Zmniejszenie do {{seats}} miejsc zaplanowane od {{date}}. Do tego dnia limit zostaje: {{limit}}.",
    seatDecreaseScheduledPeriodEnd:
      "Zmniejszenie do {{seats}} miejsc zaplanowane od nowego okresu rozliczeniowego. Do tego czasu limit zostaje: {{limit}}.",
    seatPaymentFailed:
      "Dopłata za dodatkowe miejsca nie przeszła - liczba miejsc bez zmian. Płatnik może opłacić fakturę inną kartą.",
    seatPaymentRequiresAction:
      "Bank płatnika prosi o potwierdzenie dopłaty - miejsca dojdą po potwierdzeniu na stronie faktury.",
    openInvoice: "Otwórz fakturę",
    paymentProviderRejectedChange: "Operator odrzucił zmianę liczby miejsc",
    couldChangeSeatLimit: "Nie udało się zmienić limitu miejsc",
    gracePeriodUpdated: "Okres karencji: {{days}} dni",
    couldChangeGracePeriod: "Nie udało się zmienić karencji",
    seatsExpired: "Wygaszono miejsc: {{count}}",
    couldCloseGracePeriods: "Nie udało się domknąć karencji",
    remindersDisabled: "Przypomnienia wyłączone",
    couldSaveReminderDays: "Nie udało się zapisać progów",
    remindersSent: "Wysłano przypomnień: {{count}}",
    couldSendReminders: "Nie udało się wysłać przypomnień",
    seatAdded: "Dodano miejsce",
    seatLimitReached: "Osiągnięto limit miejsc",
    // Zespół 3-20 miejsc (cennik v6.2, decyzja właściciela 2026-10-20, I9b):
    // ta sama reguła co wyzwalacze bazy - odrzucenie, nigdy przycięcie.
    teamCap: {
      status: "Zespół: {{active}}/{{max}} aktywnych miejsc (cennik v6.2: {{min}}-{{max}}).",
      aboveMax:
        "Zespół ma najwyżej {{max}} miejsc - {{requested}} to oferta Enterprise. Zmień próg organizacji na Enterprise albo zmniejsz liczbę miejsc.",
      belowMin:
        "Poniżej minimum v6.2 ({{min}}). Minimum to warunek sprzedaży, nie przydziału - miejsca można dodawać po jednym.",
      addBlocked:
        "Zespół ma już {{max}} aktywnych miejsc - kolejne miejsce dopiero po zwolnieniu albo na progu Enterprise.",
      legacyOver:
        "Limit {{limit}} miejsc sprzed reguły 3-20 zostaje (bez usuwania miejsc) - można go tylko obniżać.",
      rejected: "Zespół ma najwyżej {{max}} miejsc. Powyżej {{max}} wybierz próg Enterprise.",
    },
    seatAlreadyExists: "Miejsce już istnieje",
    invalidEmail: "Nieprawidłowy e-mail",
    couldAddSeat: "Nie udało się dodać miejsca",
    seatRemoved: "Usunięto miejsce",
    seatCount: "Liczba miejsc",
    applySeatCount: "Ustaw liczbę miejsc",
    subscription: "z subskrypcji",
    manual: "ręcznie",
    changeUpdatesPaidSubscriptionIncreases:
      "Zmiana przelicza subskrypcję u operatora: zwiększenie rozlicza się od razu, zmniejszenie od nowego okresu.",
    seatsAboveLimitStayOrganisation:
      "Miejsca ponad limit zostają w organizacji, ale tracą uprawnienia warstwy.",
    willEnterGrace: "Wejdą w karencję ({{days}} dni):",
    loseAccessImmediately: "Stracą dostęp od razu:",
    willEnterGraceNextPeriod: "Od nowego okresu rozliczeniowego wejdą w karencję ({{days}} dni):",
    loseAccessNextPeriod: "Od nowego okresu rozliczeniowego stracą dostęp:",
    gracePeriodDays: "Okres karencji w dniach",
    applyGracePeriod: "Ustaw karencję",
    closeOverdue: "Domknij zaległe",
    sendReminders: "Wyślij przypomnienia",
    afterSeatReductionPeopleAbove:
      "Po zmniejszeniu limitu osoby ponad limit zachowują pełny dostęp przez tyle dni i dostają maila z datą oraz informacją, co dalej. 0 = utrata dostępu od razu.",
    dayCount: "{{count}} dni",
    reminderDays: "Dni przypomnień",
    saveReminders: "Zapisz przypomnienia",
    reminderSlots: "{{used}}/{{max}} progów",
    disabled: "wyłączone",
    howManyDaysBeforeAccess:
      "Ile dni przed utratą dostępu wysyłamy przypomnienie (1-90, maks. 10 progów). Puste pole wyłącza przypomnienia - zostaje tylko mail o końcu dostępu.",
    seatsYetAddFirstAccount: "Brak miejsc. Dodaj pierwsze konto.",
    owner: "właściciel",
    member: "członek",
    activeSeats: "aktywne",
    invited: "zaproszony",
    grace: "karencja",
    access: "bez dostępu",
    removeSeat: "Usuń miejsce",
    accountEmail: "e-mail konta",
    addSeat: "Dodaj miejsce",
    memberOrganizations: "Organizacje członkowskie",
    corporateMembershipStrategicPartnershipMultiple:
      "Członkostwo korporacyjne i partnerstwo strategiczne z wieloma kontami-miejscami. Sprzedaż offline - tu zarządzasz organizacjami, marką i miejscami.",
    newOrganization: "Nowa organizacja",
    organizationsYetCreateFirstOne: "Brak organizacji. Utwórz pierwszą.",
    statusUpdated: "Zaktualizowano status",
    deleteOrganization: "Usuń organizację",
    manage: "Zarządzaj",
    organizationStatus: "Status organizacji",
    role: "Rola",
    deleteConfirm: 'Usunąć organizację "{{name}}"? Miejsca zostaną skasowane.',
    deleteConfirmList:
      'Usunąć organizację "{{name}}"? Miejsca zostaną skasowane. Operacji nie można cofnąć.',
    remindersDays: "Przypomnienia: {{days}} dni przed",
    graceUntil: "karencja do {{date}}",
  },
};

const en = {
  adminOrganizations: {
    saved: "Saved",
    saveConflict:
      "Someone else saved this organization in the meantime. Reload the card to see the current data, then repeat your change.",
    organizationDeleted: "Organization deleted",
    loading: "Loading...",
    organizationFound: "Organization not found.",
    loadError: "The organisations could not be loaded.",
    seatsLoadError: "The seats could not be loaded.",
    back: "Back",
    active: "active",
    suspended: "suspended",
    seatLimit: "seat limit",
    status: "Status",
    delete: "Delete",
    saving: "Saving...",
    save: "Save",
    general: "General",
    branding: "Branding",
    logos: "Logos",
    seats: "Seats",
    basics: "Basics",
    name: "Name",
    slugUrl: "Slug (URL)",
    sector: "Sector",
    description: "Description",
    contactLocation: "Contact & location",
    email: "Email",
    website: "Website",
    city: "City",
    country: "Country",
    internalNote: "Internal note",
    membership: "Membership",
    tier: "Tier",
    seatLimitLabel: "Seat limit",
    seatCountComesPaidTeam:
      "Seat count comes from the paid Team subscription - change it in the Seats tab.",
    changeSeatCountSeatsTab:
      "Change the seat count in the Seats tab - entitlements adjust immediately.",
    crmCompany: "CRM company",
    organisationLinkedSalesRecordLeads:
      "This organisation is linked to its sales record - leads, notes and B2B coupons share one company.",
    openCompanyRecord: "Open the company record",
    crmRecordLinkCreatedAutomatically:
      "The CRM record link is created automatically on the next save of this organisation.",
    brandColors: "Brand colors",
    primary: "Primary",
    accent: "Accent",
    inkText: "Ink (text)",
    brandPreview: "Brand preview",
    accentButton: "Accent button",
    outline: "Outline",
    brandHeading: "Brand heading",
    bodyCopyInkLightSurface: "Body copy in Ink on a light surface.",
    horizontalLightTheme: "Horizontal - light theme",
    lightBackgroundsUsuallyDarkLogo: "For light backgrounds; usually dark logo.",
    horizontalDarkTheme: "Horizontal - dark theme",
    darkBackgroundsUsuallyLightLogo: "For dark backgrounds; usually light logo.",
    verticalLightTheme: "Vertical - light theme",
    squareStackedLogoLightBg: "Square / stacked logo on light bg.",
    verticalDarkTheme: "Vertical - dark theme",
    squareStackedLogoDarkBg: "Square / stacked logo on dark bg.",
    previewBackgrounds: "Preview on backgrounds",
    seeHowLogoLooksWhite:
      "See how the logo looks on white, dark and brand colors - ensure the light/dark versions are chosen correctly.",
    white: "White",
    dark: "Dark",
    primaryShort: "Primary",
    accentShort: "Accent",
    whiteVertical: "White - vertical",
    darkVertical: "Dark - vertical",
    brandGradient: "Brand gradient",
    greySurface: "Grey surface",
    favicon: "Favicon",
    squareIcon32512px: "Square icon (32-512px)",
    usedEmailsExports: "Used in emails and exports.",
    seatLimitUpdated: "Seat limit: {{limit}} (suspended: {{suspended}})",
    seatDecreaseScheduled:
      "Decrease to {{seats}} seats scheduled from {{date}}. Until then the limit stays at {{limit}}.",
    seatDecreaseScheduledPeriodEnd:
      "Decrease to {{seats}} seats scheduled from the next billing period. Until then the limit stays at {{limit}}.",
    seatPaymentFailed:
      "The payment for the extra seats failed - the seat count is unchanged. The payer can pay the invoice with another card.",
    seatPaymentRequiresAction:
      "The payer's bank asks to confirm the payment - the seats are added once it is confirmed on the invoice page.",
    openInvoice: "Open invoice",
    paymentProviderRejectedChange: "The payment provider rejected the change",
    couldChangeSeatLimit: "Could not change the seat limit",
    gracePeriodUpdated: "Grace period: {{days}} days",
    couldChangeGracePeriod: "Could not change the grace period",
    seatsExpired: "Seats moved out of grace: {{count}}",
    couldCloseGracePeriods: "Could not close grace periods",
    remindersDisabled: "Reminders disabled",
    couldSaveReminderDays: "Could not save reminder days",
    remindersSent: "Reminders sent: {{count}}",
    couldSendReminders: "Could not send reminders",
    seatAdded: "Seat added",
    seatLimitReached: "Seat limit reached",
    teamCap: {
      status: "Team: {{active}}/{{max}} active seats (pricing v6.2: {{min}}-{{max}}).",
      aboveMax:
        "Team allows at most {{max}} seats - {{requested}} is an Enterprise offer. Switch the organisation to Enterprise or reduce the number of seats.",
      belowMin:
        "Below the v6.2 minimum ({{min}}). The minimum is a sales condition, not an allocation rule - seats can be added one at a time.",
      addBlocked:
        "This Team already has {{max}} active seats - another seat needs a freed seat or the Enterprise tier.",
      legacyOver:
        "The limit of {{limit}} seats set before the 3-20 rule stays (no seats removed) - it can only be lowered.",
      rejected: "Team allows at most {{max}} seats. Above {{max}}, choose the Enterprise tier.",
    },
    seatAlreadyExists: "Seat already exists",
    invalidEmail: "Invalid email",
    couldAddSeat: "Could not add seat",
    seatRemoved: "Seat removed",
    seatCount: "Seat count",
    applySeatCount: "Apply seat count",
    subscription: "from subscription",
    manual: "manual",
    changeUpdatesPaidSubscriptionIncreases:
      "The change updates the paid subscription: increases bill immediately, decreases apply from the next period.",
    seatsAboveLimitStayOrganisation:
      "Seats above the limit stay in the organisation but lose their tier entitlements.",
    willEnterGrace: "Will enter grace ({{days}} days):",
    loseAccessImmediately: "Will lose access immediately:",
    willEnterGraceNextPeriod: "From the next billing period will enter grace ({{days}} days):",
    loseAccessNextPeriod: "From the next billing period will lose access:",
    gracePeriodDays: "Grace period in days",
    applyGracePeriod: "Apply grace period",
    closeOverdue: "Close overdue",
    sendReminders: "Send reminders",
    afterSeatReductionPeopleAbove:
      "After a seat reduction, people above the limit keep full access for this many days and receive an email with the date and next steps. 0 = access ends immediately.",
    dayCount: "{{count}} d",
    reminderDays: "Reminder days",
    saveReminders: "Save reminders",
    reminderSlots: "{{used}}/{{max}} steps",
    disabled: "disabled",
    howManyDaysBeforeAccess:
      "How many days before access ends we send a reminder (1-90, up to 10 steps). Leave empty to disable reminders - only the final email remains.",
    seatsYetAddFirstAccount: "No seats yet. Add the first account.",
    owner: "owner",
    member: "member",
    activeSeats: "active",
    invited: "invited",
    grace: "grace",
    access: "no access",
    removeSeat: "Remove seat",
    accountEmail: "account email",
    addSeat: "Add seat",
    memberOrganizations: "Member organizations",
    corporateMembershipStrategicPartnershipMultiple:
      "Corporate membership and strategic partnership with multiple seat accounts. Sold offline - here you manage organizations, branding and seats.",
    newOrganization: "New organization",
    organizationsYetCreateFirstOne: "No organizations yet. Create the first one.",
    statusUpdated: "Status updated",
    deleteOrganization: "Delete organization",
    manage: "Manage",
    organizationStatus: "Organization status",
    role: "Role",
    deleteConfirm: 'Delete organization "{{name}}"? Its seats will be removed.',
    deleteConfirmList:
      'Delete organization "{{name}}"? Its seats will be removed. This cannot be undone.',
    remindersDays: "Reminders: {{days}} days before",
    graceUntil: "grace until {{date}}",
  },
};

// Explicit registration must survive both Vite and Nitro tree shaking.
// Keep the legacy side-effect import contract, and avoid repeated deep merges.
let registered = false;
export function ensureI18n(): void {
  if (registered) return;
  registered = true;
  i18n.addResourceBundle("pl", "translation", pl, true, true);
  i18n.addResourceBundle("en", "translation", en, true, true);
}
ensureI18n();
