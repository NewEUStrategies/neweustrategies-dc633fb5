// Słownik karty użytkownika w administracji (PL/EN) - dane profilu, weryfikacja,
// odznaki, wnioski eksperckie i zgody prywatnościowe.
//
// PO CO POWSTAŁ. Karta niosła CZTERY kopie bliźniaka `L(pl, en)`, a język
// wędrował w dół drzewa jako `prop isPL` do trzech komponentów potomnych -
// wyłącznie po to, żeby te bliźniaki miały czym rozstrzygać. Prop języka jest
// zbędny: `useTranslation()` sięga po ten sam kontekst w każdym miejscu drzewa,
// więc trzy komponenty przestały przyjmować cokolwiek poza swoim `userId`.
//
// Osobno: tablica kategorii zgód trzymała pary `{ pl, en }` i powstawała od
// nowa przy każdym renderze. Teraz to stała modułowa z jawnymi kluczami -
// kolejność (`necessary` pierwsza) jest częścią umowy z bannerem cookies.
import i18n from "./i18n";

const pl = {
  // Etykiety ról (`ROLE_LABEL_KEYS` w `authz/roleLabels.ts`) były kiedyś
  // `defaultValue` sklejanym z identyfikatora roli, czyli angielskim enumem
  // z wielkiej litery także po polsku. Dziś `admin.users.roles.{admin,editor,
  // author,user}` należy do słownika panelu (`i18n-admin-core.ts`, do
  // 2026-10-17 RDZEŃ `locale/*.ts`); tutaj jest wyłącznie rola, której
  // właściciel nie zna. Pełna kopia gałęzi z overwrite=true rozjechała się
  // z rdzeniem („Admin" kontra „Administrator" w EN), więc napis roli zależał od
  // tego, czy ta nakładka zdążyła się zarejestrować - pilnuje tego
  // `i18nOverlayIntegrity.gate.test.ts`.
  admin: {
    users: {
      roles: {
        super_admin: "Super admin",
      },
    },
  },
  adminUsers: {
    subStatusActive: "Aktywna",
    subStatusPending: "Oczekująca",
    subStatusRefunded: "Zwrócona",
    subStatusCanceled: "Anulowana",
    bulkRoleSummary_one: "Wybrany użytkownik: {{count}}. Rola, którą otrzyma: {{role}}.",
    bulkRoleSummary_few: "Wybranych użytkowników: {{count}}. Rola, którą otrzymają: {{role}}.",
    bulkRoleSummary_many: "Wybranych użytkowników: {{count}}. Rola, którą otrzymają: {{role}}.",
    bulkRoleSummary_other: "Wybranych użytkowników: {{count}}. Rola, którą otrzymają: {{role}}.",
    bulkRoleUpdated_one: "Zaktualizowano {{count}} użytkownika",
    bulkRoleUpdated_few: "Zaktualizowano {{count}} użytkowników",
    bulkRoleUpdated_many: "Zaktualizowano {{count}} użytkowników",
    bulkRoleUpdated_other: "Zaktualizowano {{count}} użytkowników",
    bulkRoleFailed_one: "Nie udało się zaktualizować {{count}} użytkownika",
    bulkRoleFailed_few: "Nie udało się zaktualizować {{count}} użytkowników",
    bulkRoleFailed_many: "Nie udało się zaktualizować {{count}} użytkowników",
    bulkRoleFailed_other: "Nie udało się zaktualizować {{count}} użytkowników",
    invitesSent_one: "Wysłano {{count}} zaproszenie",
    invitesSent_few: "Wysłano {{count}} zaproszenia",
    invitesSent_many: "Wysłano {{count}} zaproszeń",
    invitesSent_other: "Wysłano {{count}} zaproszeń",
    invitesFailed_one: "Nie udało się wysłać {{count}} zaproszenia",
    invitesFailed_few: "Nie udało się wysłać {{count}} zaproszeń",
    invitesFailed_many: "Nie udało się wysłać {{count}} zaproszeń",
    invitesFailed_other: "Nie udało się wysłać {{count}} zaproszeń",
    withoutInvitation_one: "{{count}} adres bez zaproszenia",
    withoutInvitation_few: "{{count}} adresy bez zaproszenia",
    withoutInvitation_many: "{{count}} adresów bez zaproszenia",
    withoutInvitation_other: "{{count}} adresów bez zaproszenia",
    subscription: "Bez subskrypcji",
    emails: "Brak adresów e-mail",
    invitations: "Zaproszenia",
    importTeamONas: "Import zespołu z /o-nas",
    inviteUser: "Zaproś użytkownika",
    searchNameEmailSlug: "Szukaj po nazwie, e-mailu, slug…",
    allRoles: "Wszystkie role",
    role: "Bez roli",
    allSubscriptions: "Wszystkie subskrypcje",
    allStatuses: "Wszystkie statusy",
    grouping: "Bez grupowania",
    groupRole: "Grupuj wg roli",
    groupPlan: "Grupuj wg planu",
    groupSubscriptionStatus: "Grupuj wg statusu subskrypcji",
    clear: "Wyczyść",
    selected: "zaznaczonych",
    bulkChangeRole: "Zmień rolę…",
    applyRole: "Zastosuj rolę",
    resendInvitations: "Wyślij ponownie zaproszenia",
    clearSelection: "Wyczyść zaznaczenie",
    confirmRoleChange: "Potwierdź zmianę roli",
    cancel: "Anuluj",
    yesChangeRole: "Tak, zmień rolę",
    selectAll: "Zaznacz wszystkie",
    subscription2: "Subskrypcja",
    signUser: "Zaloguj jako tego użytkownika",
    results: "Brak wyników",
    noMatch: "Nikt nie pasuje do szukanego tekstu i filtrów.",
    listFailed: "Nie udało się wczytać listy użytkowników.",
    subscriptionsFailed:
      "Nie udało się odczytać subskrypcji, więc kolumna i filtry subskrypcji są niepełne.",
    couldUpdateBadge: "Nie udało się zmienić odznaki",
    askExpertButtonOnProfile: 'Przycisk "Zapytanie do eksperta" na profilu tego użytkownika.',
    verifiedAt: "Zweryfikowany {{at}}",
    verificationDrivesBadge: "Steruje odznaką w katalogu osób i filtrem „tylko zweryfikowani”.",
    consentNecessary: "Niezbędne",
    consentFunctional: "Funkcjonalne",
    consentAnalytics: "Analityczne",
    consentMarketing: "Marketingowe",
    backList: "Wróć do listy",
    userFound: "Nie znaleziono użytkownika.",
    impersonationActive: "Tryb podglądu aktywny",
    sign: "Zaloguj jako",
    publicProfile: "Profil publiczny",
    changePhoto: "Zmień zdjęcie",
    changeRole: "Zmień rolę",
    details: "Informacje",
    jobTitle: "Stanowisko",
    company: "Firma",
    specialization: "Specjalizacja",
    location: "Lokalizacja",
    contactEmail: "Email kontaktowy",
    phone: "Telefon",
    bio: "Biogram",
    summary: "Krótki opis",
    socialMedia: "Media społecznościowe",
    metadata: "Metadane",
    updated: "Aktualizacja",
    gender: "Płeć",
    professionalVerification: "Weryfikacja zawodowa",
    badges: "Odznaki",
    privacyConsent: "Zgody prywatności",
    expertRequests: "Zapytania do eksperta",
    actions: "Akcje",
    accountStatus: "Status konta",
    statusActive: "Aktywne",
    statusPendingEmail: "Czeka na potwierdzenie e-maila",
    statusInvited: "Zaproszony - konto niepotwierdzone",
    statusBanned: "Zablokowane",
    statusNeverSignedIn: "Nigdy się nie zalogował",
    statusMissing: "Brak konta logowania",
    statusUnknown: "Nieznany",
    emailConfirmed: "Potwierdzenie e-maila",
    lastSignIn: "Ostatnie logowanie",
    signInMethods: "Metody logowania",
    twoFactor: "Weryfikacja dwuetapowa",
    invitation: "Zaproszenie",
    resendActivationEmail: "Wyślij ponownie e-mail aktywacyjny",
    sendActivationEmail: "Wyślij link aktywacyjny",
    activationSendUsage: "Wysyłki: {{count}} z {{limit}}",
    activationSendLimitReached: "Osiągnięto limit 5 wysyłek aktywacyjnych.",
    editAccount: "Edytuj konto",
    moreActions: "Więcej działań",
    activationResent: "E-mail aktywacyjny został wysłany ponownie.",
    activationResendError: "Nie udało się ponownie wysłać e-maila aktywacyjnego.",
    // Wyniki wysyłki zaproszeń (`invitationErrorKey`). Treść bez nazwy
    // organizacji, bez identyfikatora i bez rozróżniania przyczyn odmowy.
    invitationErrTargetUnavailable:
      "Tego adresu nie można zaprosić do Twojej organizacji. Jeśli ta osoba ma już konto na platformie, przeniesienie go wymaga jej zgody i udziału administratora platformy.",
    invitationErrRoleNotAllowed: "Tej roli nie można nadać zaproszeniem. Wybierz rolę z listy.",
    invitationErrCreateFailed:
      "Nie udało się założyć konta dla tego adresu. Spróbuj ponownie za chwilę.",
    invitationErrWriteFailed:
      "Nie udało się zapisać danych konta, więc zaproszenie nie zostało wysłane. Spróbuj ponownie za chwilę.",
    invitationErrEmailFailed:
      "Konto jest gotowe, ale wiadomości nie udało się wysłać. Spróbuj ponownie za chwilę.",
    invitationErrEmailSuppressed:
      "Ten adres jest zablokowany po odbiciu albo zgłoszeniu wiadomości, więc zaproszenie nie zostało wysłane. Dopóki blokada trwa, ponowienie nie pomoże - poproś o inny adres.",
    invitationErrDirectoryUnavailable:
      "Nie udało się sprawdzić katalogu kont, więc zaproszenie nie zostało wysłane. Spróbuj ponownie za chwilę.",
    invitationErrRevoked: "To zaproszenie zostało wycofane. Wyślij tej osobie nowe.",
    invitationErrNotFound: "Tego zaproszenia już nie ma. Odśwież listę.",
    invitationErrAlreadyAccepted:
      "Ta osoba przyjęła już zaproszenie, więc nie można go wycofać. Rolę zmienisz na karcie użytkownika.",
    invitationErrWithdrawalIncomplete:
      "Nie udało się wycofać zaproszenia do końca: rola albo link mogą nadal działać. Wycofaj je ponownie.",
    invitationErrGeneric:
      "Nie udało się wysłać zaproszenia. Spróbuj ponownie albo skontaktuj się z administratorem platformy.",
    yes: "Tak",
    no: "Nie",
    never: "Nigdy",
    dangerZone: "Strefa niebezpieczna",
    deleteAccount: "Usuń konto",
    deleteAccountDesc:
      "Nieodwracalnie usuwa konto i dane osobowe. Dowody księgowe zostają w systemie w formie zanonimizowanej.",
    deleteAccountConfirmTitle: "Usunąć konto na stałe?",
    deleteAccountConfirmDesc:
      "Aby potwierdzić, wpisz adres e-mail konta. Tej operacji nie da się cofnąć.",
    deleteAccountConfirmPlaceholder: "adres e-mail konta",
    deleteAccountSubmit: "Usuń na stałe",
    deleteAccountDone: "Konto zostało usunięte.",
    mfaRequired:
      "Ta operacja wymaga potwierdzenia drugim składnikiem (MFA). Wyloguj się i zaloguj ponownie z kodem z aplikacji uwierzytelniającej, a potem spróbuj jeszcze raz.",
    adminRoleRequired: "To może zrobić tylko administrator.",
    accountErrOutsideTenant:
      "To konto nie należy do Twojej organizacji, więc nie możesz nim zarządzać. Poproś administratora właściwej organizacji.",
    accountErrSelfDelete:
      "Nie możesz usunąć własnego konta z panelu. Poproś innego administratora.",
    accountErrSuperAdminRequired:
      "To konto ma rolę super administratora - może je usunąć tylko inny super administrator.",
    accountErrConfirmMismatch:
      "Wpisany adres e-mail nie zgadza się z adresem tego konta. Wpisz go dokładnie tak, jak widnieje powyżej.",
    accountErrLookupFailed:
      "Nie udało się sprawdzić danych konta. Odśwież stronę i spróbuj ponownie.",
    accountErrDeleteFailed:
      "Nie udało się usunąć konta. Spróbuj ponownie za chwilę - jeśli błąd się powtórzy, skontaktuj się z pomocą techniczną.",
    accountErrGeneric: "Operacja się nie powiodła. Spróbuj ponownie.",

    allUsers: "Wszyscy użytkownicy",
    back: "Wróć",
    expertProfileEdit: "Profil eksperta (edycja)",
    saved: "Zapisano",
    profileVerified: "Profil zweryfikowany",
    manualGrantIndependentEMail:
      "Nadanie ręczne jest niezależne od weryfikacji po domenie e-mail - przegląd zbiorczy nie cofa decyzji administratora.",
    changingRequiresAdminSuperAdmin: "Zmiana wymaga roli admin lub super admin.",
    showRequestButton: "Pokazuj przycisk zapytania",
    loading: "Ładowanie...",
    userHasSavedConsentYet: "Użytkownik nie zapisał jeszcze zgód.",
    granted: "Zgoda",
    denied: "Brak",
    updated2: "Aktualizacja:",
    version: "Wersja:",
  },
};

const en = {
  admin: {
    users: {
      roles: {
        super_admin: "Super admin",
      },
    },
  },
  adminUsers: {
    subStatusActive: "Active",
    subStatusPending: "Pending",
    subStatusRefunded: "Refunded",
    subStatusCanceled: "Canceled",
    bulkRoleSummary_one: "Selected users: {{count}}. Role they will receive: {{role}}.",
    bulkRoleSummary_other: "Selected users: {{count}}. Role they will receive: {{role}}.",
    bulkRoleUpdated_one: "Updated {{count}} user",
    bulkRoleUpdated_other: "Updated {{count}} users",
    bulkRoleFailed_one: "Could not update {{count}} user",
    bulkRoleFailed_other: "Could not update {{count}} users",
    invitesSent_one: "Sent {{count}} invitation",
    invitesSent_other: "Sent {{count}} invitations",
    invitesFailed_one: "Could not send {{count}} invitation",
    invitesFailed_other: "Could not send {{count}} invitations",
    withoutInvitation_one: "{{count}} address without an invitation",
    withoutInvitation_other: "{{count}} addresses without an invitation",
    subscription: "No subscription",
    emails: "No emails",
    invitations: "Invitations",
    importTeamONas: "Import team from /o-nas",
    inviteUser: "Invite user",
    searchNameEmailSlug: "Search name, email, slug…",
    allRoles: "All roles",
    role: "No role",
    allSubscriptions: "All subscriptions",
    allStatuses: "All statuses",
    grouping: "No grouping",
    groupRole: "Group by role",
    groupPlan: "Group by plan",
    groupSubscriptionStatus: "Group by subscription status",
    clear: "Clear",
    selected: "selected",
    bulkChangeRole: "Change role…",
    applyRole: "Apply role",
    resendInvitations: "Resend invitations",
    clearSelection: "Clear selection",
    confirmRoleChange: "Confirm role change",
    cancel: "Cancel",
    yesChangeRole: "Yes, change role",
    selectAll: "Select all",
    subscription2: "Subscription",
    signUser: "Sign in as this user",
    results: "No results",
    noMatch: "Nobody matches the search and filters.",
    listFailed: "The user list could not be loaded.",
    subscriptionsFailed:
      "Subscriptions could not be read, so the subscription column and filters are incomplete.",
    couldUpdateBadge: "Could not update the badge",
    askExpertButtonOnProfile: 'The "Ask the expert" button on this user\'s profile.',
    verifiedAt: "Verified on {{at}}",
    verificationDrivesBadge: 'Drives the directory badge and the "verified only" filter.',
    consentNecessary: "Necessary",
    consentFunctional: "Functional",
    consentAnalytics: "Analytics",
    consentMarketing: "Marketing",
    backList: "Back to list",
    userFound: "User not found.",
    impersonationActive: "Impersonation active",
    sign: "Sign in as",
    publicProfile: "Public profile",
    changePhoto: "Change photo",
    changeRole: "Change role",
    details: "Details",
    jobTitle: "Job title",
    company: "Company",
    specialization: "Specialization",
    location: "Location",
    contactEmail: "Contact email",
    phone: "Phone",
    bio: "Bio",
    summary: "Summary",
    socialMedia: "Social media",
    metadata: "Metadata",
    updated: "Updated",
    gender: "Gender",
    professionalVerification: "Professional verification",
    badges: "Badges",
    privacyConsent: "Privacy consent",
    expertRequests: "Expert requests",
    actions: "Actions",
    accountStatus: "Account status",
    statusActive: "Active",
    statusPendingEmail: "Awaiting e-mail confirmation",
    statusInvited: "Invited - not confirmed yet",
    statusBanned: "Blocked",
    statusNeverSignedIn: "Never signed in",
    statusMissing: "No sign-in account",
    statusUnknown: "Unknown",
    emailConfirmed: "E-mail confirmed",
    lastSignIn: "Last sign-in",
    signInMethods: "Sign-in methods",
    twoFactor: "Two-factor authentication",
    invitation: "Invitation",
    resendActivationEmail: "Resend activation e-mail",
    sendActivationEmail: "Send activation link",
    activationSendUsage: "Sends: {{count}} of {{limit}}",
    activationSendLimitReached: "The limit of 5 activation sends has been reached.",
    editAccount: "Edit account",
    moreActions: "More actions",
    activationResent: "The activation e-mail has been sent again.",
    activationResendError: "The activation e-mail could not be sent again.",
    invitationErrTargetUnavailable:
      "This address can't be invited to your organisation. If the person already has an account on the platform, moving it requires their consent and a platform administrator.",
    invitationErrRoleNotAllowed:
      "This role can't be granted with an invitation. Choose a role from the list.",
    invitationErrCreateFailed:
      "The account for this address couldn't be created. Try again in a moment.",
    invitationErrWriteFailed:
      "The account data couldn't be saved, so the invitation wasn't sent. Try again in a moment.",
    invitationErrEmailFailed:
      "The account is ready, but the message couldn't be sent. Try again in a moment.",
    invitationErrEmailSuppressed:
      "This address is blocked after a bounce or a complaint, so the invitation wasn't sent. Retrying won't help while the block lasts - ask for another address.",
    invitationErrDirectoryUnavailable:
      "The account directory couldn't be checked, so the invitation wasn't sent. Try again in a moment.",
    invitationErrRevoked: "This invitation has been revoked. Send this person a new one.",
    invitationErrNotFound: "This invitation no longer exists. Refresh the list.",
    invitationErrAlreadyAccepted:
      "This person has already accepted the invitation, so it can't be revoked. You can change the role on the user page.",
    invitationErrWithdrawalIncomplete:
      "The invitation wasn't fully revoked: the role or the link may still work. Revoke it again.",
    invitationErrGeneric:
      "The invitation couldn't be sent. Try again or contact a platform administrator.",
    yes: "Yes",
    no: "No",
    never: "Never",
    dangerZone: "Danger zone",
    deleteAccount: "Delete account",
    deleteAccountDesc:
      "Permanently deletes the account and personal data. Accounting evidence stays in the system in anonymised form.",
    deleteAccountConfirmTitle: "Delete this account permanently?",
    deleteAccountConfirmDesc:
      "Type the account e-mail address to confirm. This action cannot be undone.",
    deleteAccountConfirmPlaceholder: "account e-mail address",
    deleteAccountSubmit: "Delete permanently",
    deleteAccountDone: "The account has been deleted.",
    mfaRequired:
      "This action needs second-factor (MFA) verification. Sign out and sign in again with the code from your authenticator app, then try again.",
    adminRoleRequired: "Only an administrator can do this.",
    accountErrOutsideTenant:
      "This account does not belong to your organisation, so you cannot manage it. Ask an administrator of that organisation.",
    accountErrSelfDelete:
      "You cannot delete your own account from the panel. Ask another administrator.",
    accountErrSuperAdminRequired:
      "This account has the super administrator role - only another super administrator can delete it.",
    accountErrConfirmMismatch:
      "The e-mail you typed does not match this account. Enter it exactly as shown above.",
    accountErrLookupFailed: "We could not verify the account details. Refresh the page and retry.",
    accountErrDeleteFailed:
      "The account could not be deleted. Try again shortly - if it keeps failing, contact support.",
    accountErrGeneric: "The operation failed. Please try again.",

    allUsers: "All users",
    back: "Back",
    expertProfileEdit: "Expert profile (edit)",
    saved: "Saved",
    profileVerified: "Profile verified",
    manualGrantIndependentEMail:
      "A manual grant is independent of e-mail domain verification - the bulk review does not undo an administrator's decision.",
    changingRequiresAdminSuperAdmin: "Changing this requires the admin or super admin role.",
    showRequestButton: "Show request button",
    loading: "Loading...",
    userHasSavedConsentYet: "User has not saved consent yet.",
    granted: "Granted",
    denied: "Denied",
    updated2: "Updated:",
    version: "Version:",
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
