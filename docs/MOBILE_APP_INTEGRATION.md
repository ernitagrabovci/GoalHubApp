# GoalHub — Kërkesa integrimi për Mobile App

> **Për:** agjenti/zhvilluesi i aplikacionit mobile
> **Qëllimi:** të implementohet **hyrja/regjistrimi me Google** dhe
> **pagesa e abonimit me Paddle**, duke u mbështetur te backend-i ekzistues i GoalHub.
> Backend-i është i gatshëm për pjesën më të madhe; këtij dokumenti duhet t'i
> përmbahet kontratave të përshkruara më poshtë.

---

## 1. Arkitektura në një shikim

```
┌──────────────┐   ID token (Google)    ┌───────────────────────────┐
│  Mobile app  │ ─────────────────────► │  GoalHub API (Laravel)     │
│              │ ◄───────────────────── │  /api/auth, /api/v1        │
│              │   Sanctum bearer token  │                           │
│              │                         │  Paddle webhook (server)  │
│              │   WebView (checkout)    │        ▲                  │
│              │ ──────────────────────► │        │                  │
└──────────────┘                         └────────┼──────────────────┘
                                                  │
                                          ┌───────┴───────┐
                                          │    Paddle     │
                                          │ (Merchant of  │
                                          │  Record)      │
                                          └───────────────┘
```

- **App-i NUK merret me kartela.** Paddle mblidh të dhënat e pagesës brenda
  një faqe web që serveri e servir; kartela nuk kalon kurrë nga app-i as nga API-ja.
- **App-i NUK krijon page.** Regjistrimi me Google hap një llogari
  administrator + klub me trial 14-ditor (bëhet nga serveri).
- Të gjitha thirrjet API kërkojnë headerin:
  ```
  Authorization: Bearer <sanctum_token>
  Accept: application/json
  ```
  (Pa `Accept: application/json`, Laravel kthen HTML — mos e hiqni.)

### Base URL

| Ambient | Base URL |
|---------|----------|
| Prod | `https://<domain-prod>/api` (do të konfirmohet) |
| iOS Simulator (lokale) | `http://localhost:8001/api` |
| Android Emulator (lokale) | `http://10.0.2.2:8001/api` |
| Pajisje fizike (lokale) | `http://<IP-lokale-e-PC>/8001/api` |

> **Kujdes lokal:** URL-ja e pagesës që kthen `checkout-session` ndërtohet me
> `APP_URL` të serverit. Për pajisje fizike, `APP_URL` duhet të jetë adresa e
> arritshme nga pajisja, përndryshe WebView nuk e hap faqen.

---

## 2. Parakushte (para se të fillojë zhvillimi)

### 2.1 Në Google Cloud (bëhet një herë)
- **OAuth client Android**: package name i app-it + SHA-1 i certifikatës së nënshkrimit.
- **OAuth client iOS**: bundle ID.
- Ruhet **Web client ID** ekzistues — ky është `serverClientId` që app-i duhet
  t'ia japë SDK-së native, që ID token-i të ketë `aud` = web client ID.

### 2.2 Ndryshime të vogla në backend (do të bëhen nga ekipi i backend-it, jo nga app-i)
1. Verifikimi i ID token-it do të pranojë një **listë client-ID-sh** (web + android + ios)
   për fushën `azp`. Pa këtë, token-i native refuzohet (401).
2. Endpoint-et Google do të kontrollojnë `is_active` (sot mungon kontrolli).
3. (Opsionale) Alias `/api/v1/auth/google/*` — ndërkohë app-i përdor `/api/auth/google/*`.

> App-i mund të zhvillohet paralel; thjesht kini parasysh se deri sa të bëhet
> ndryshimi 1, token-i native mund të mos pranohet në ambientin e dev.

### 2.3 Vendim biznesi (duhet konfirmuar)
Politikat e App Store / Google Play për abonime dixhitale brenda app-it (IAP).
Ky dokument përshkruan rrugën **WebView + Paddle** (në përputhje me backend-in).
Nëse vendoset IAP, kjo pjesë rihartohet — mos e implementoni pa konfirmim.

---

## 3. Google Sign-in / Sign-up

### 3.1 Rrjedha e rekomanduar (native, credentials flow)

1. Përdoruesi shtyp "Vazhdo me Google".
2. SDK-ja native merr **ID token** (JWT):
   - Android (Credential Manager): `serverClientId = <WEB_CLIENT_ID>`
   - iOS (GoogleSignIn): `GIDConfiguration(serverClientID: <WEB_CLIENT_ID>)`
3. App-i provon **login**; nëse llogaria s'ekziston (404), provon **signup**;
   nëse signup kthen 409 (`shouldLogin`), bën login.
4. Ruhet `token` në storage të sigurt (Keychain / Keystore / SecureStore).
5. Nga ky moment çdo thirrje te `/api/v1/*` përdor `Authorization: Bearer <token>`.

```
login(credential)
  ├─ 200 → ruaj token → vazhdo në app
  ├─ 404 → signup(credential)
  │         ├─ 201 → ruaj token → vazhdo
  │         └─ 409 → login(credential) → 200 → ruaj token
  └─ 401 → trego gabim (token i pavlefshëm/skaduar)
```

> Mos përdorni redirect flow-in e web-it (`/api/auth/google/redirect`); ai është për browser.

### 3.2 Endpoint-et

#### `POST /api/auth/google/login`
Trup: `{ "credential": "<google_id_token>" }`

| Statusi | Kuptimi | Trupi |
|---------|---------|-------|
| 200 | OK | `session` (shih 3.3) |
| 401 | ID token i pavlefshëm | `{ "message": "Invalid Google token" }` |
| 404 | S'ka llogari me atë email | `{ "message": "No account found. Please sign up first." }` |

#### `POST /api/auth/google/signup`
Trup: `{ "credential": "<google_id_token>" }`

| Statusi | Kuptimi | Trupi |
|---------|---------|-------|
| 201 | Llogari e re + klub trial 14-ditor | `session` (shih 3.3) |
| 409 | Emaili ekziston — bëj login | `{ "shouldLogin": true }` |
| 401 | ID token i pavlefshëm | `{ "message": "Invalid Google token" }` |

### 3.3 Forma e përgjigjes `session`

```json
{
  "token": "1|xxxxxxxxxxxxxxxx",
  "user": {
    "id": 12,
    "name": "Ardit Llapashtica",
    "email": "ardit@example.com",
    "role": "administrator",
    "avatar": null
  },
  "club": {
    "id": 3,
    "name": "FC Prishtina",
    "subscription_status": "trial",
    "subscription_plan": null
  },
  "subscription_active": true,
  "has_subscription": false
}
```

- `role` ∈ `administrator | trainer | assistant_trainer | technical_staff | player | parent | financier`.
  UI-ja duhet të respektojë rolin (p.sh. login social krijon gjithmonë `administrator`).
- `club` mund të jetë `null` (p.sh. disa role pa klub) — mos supozoni që ekziston.
- `club.subscription_plan` kthehet nga login dhe `/api/v1/auth/me`; **përgjigjet 201 të signup-it nuk e përfshijnë këtë fushë** — trajto fushën që mungon si `null`.
- `avatar` shpesh është `null` për llogari Google — përdor inicialet si fallback.
- **2FA:** login-i me Google aktualisht e anashkalon 2FA. Mos shtoni logjikë klientëse për këtë.

### 3.4 Endpoint-e të tjera auth (v1)

| Metoda | Rruga | Trupi | Shënim |
|--------|-------|-------|--------|
| POST | `/api/v1/auth/login` | `{email,password}` | 200 `session`; 401; 403 llogari e çaktivizuar; 200 me `{two_factor_required:true, challenge_token, expires_in}` |
| POST | `/api/v1/auth/two-factor/challenge` | `{challenge_token, code}` | 200 `session` |
| POST | `/api/v1/auth/signup` | `{name,email,password}` | 201 `session` (admin + trial) |
| POST | `/api/v1/auth/logout` | — | revokon tokenin aktual (Bearer i detyrueshëm) |
| GET | `/api/v1/auth/me` | — | `{user, club, subscription_active, has_subscription}` |
| POST | `/api/v1/auth/forgot-password` | `{email}` | përgjigje gjithmonë 200 (anti-enumeration) |
| POST | `/api/v1/auth/reset-password` | `{token,email,password,password_confirmation}` | |
| POST | `/api/v1/auth/change-password` | `{current_password,password,password_confirmation}` | Bearer i detyrueshëm |
| GET | `/api/v1/auth/two-factor/status` | — | `{enabled, confirmed_at, recovery_codes_remaining}` (Bearer) |
| POST | `/api/v1/auth/two-factor/setup` | — | `{secret, otpauth_url}`; 409 nëse 2FA është aktiv |
| POST | `/api/v1/auth/two-factor/confirm` | `{code}` | `{enabled, recovery_codes}` |
| POST | `/api/v1/auth/two-factor/disable` | `{password, code}` | |

**Rate limiting:** `login`/`signup` lejojnë 10 kërkesa/minutë për IP; `forgot-password`, `reset-password` dhe `two-factor/challenge` lejojnë 5/minutë (`429`). Mos bëj retry agresiv.

---

## 4. Paddle — pagesa e abonimit

### 4.1 Parimi
Paddle është **Merchant of Record**: mblidh taksat, lëshon faturat, dhe të dhënat
e kartelës mbeten te Paddle. Serveri ynë aktivizon abonimin kur merr **webhook**
nga Paddle (dhe verifikim shtesë server-side). Pra:

- App-i **nuk** shfaq formë kartele.
- App-i **nuk** vendos statusin e abonimit — e lexon nga serveri.

### 4.2 Rrjedha

```
1) App: GET /api/v1/subscription/checkout-session[?plan=pro|enterprise]
        (Bearer)  →  { "url": "https://<server>/auth/webview/payment?..." }
2) App: hap `url` në WebView (pa headers, pa token në URL)
3) Përdoruesi zgjedh planin dhe paguan brenda WebView (Paddle Checkout overlay)
4) Faqja poston mesazhe në ReactNativeWebView:
      {"type":"subscription:completed"}
      {"type":"subscription:closed"}
      {"type":"subscription:error","message":"..."}
5) Në "completed": app-i POLL-on GET /api/v1/auth/me çdo 1s (max ~20s)
      derisa "subscription_active" === true → mbyll WebView-in
6) Në "closed": mbyll WebView-in, kthe përdoruesin te ekrani i planeve
```

> URL-ja është **e firmosur dhe skadon pas 2 minutash** dhe krijon një sesion web
> për përdoruesin — prandaj hapet direkt, pa modifikuar parametrat. Nëse ka skaduar
> (faqja kthen 403), kërko përsëri `checkout-session`.

### 4.3 Kontratat

#### `GET /api/v1/subscription/checkout-session`
Auth: Bearer. Query opsional: `plan=pro|enterprise` (pa të, faqja shfaq zgjedhësin).

| Statusi | Kuptimi |
|---------|---------|
| 200 | `{ "url": "<signed url, 2 min>" }` |
| 403 | përdorues i çaktivizuar |
| 422 | përdoruesi s'ka klub (`No club to subscribe to.`) |
| 429 | shumë kërkesa |

#### `GET /api/v1/auth/me` (për polling dhe për gating)
```json
{
  "user": { "id": 12, "name": "...", "email": "...", "role": "administrator", "avatar": null },
  "club": { "id": 3, "name": "...", "subscription_status": "active", "subscription_plan": "Professional" },
  "subscription_active": true,
  "has_subscription": true
}
```
- `subscription_active: true` ⇒ qasje e plotë.
- Paywall-i gjykohet **vetëm me `subscription_active`**. `has_subscription` është informativ — tregon nëse klubi ka pasur ndonjëherë abonim Paddle. Një klub në trial ka
  `has_subscription: false` por `subscription_active: true`; **mos e drejto te pagesa** në këtë rast.

### 4.4 Kërkesa për WebView

- JavaScript **i aktivizuar** (i detyrueshëm për Paddle.js).
- Bridge-i `ReactNativeWebView` ekziston automatikisht në React Native WebView.
  Në framework tjetër, siguro një objekt `window.ReactNativeWebView.postMessage`
  që transmeton string-un JSON te app-i.
- Cookies të aktivizuara (sesioni i pagesës është cookie server-side).
- Mos injekto tokenin Bearer në URL ose në header-a të WebView-it.
- Lejo navigimin vetëm te domain-i i serverit tonë; Paddle Checkout shfaqet si
  overlay brenda faqes (nuk kërkon navigim te domain tjetër).
- Butoni Back (Android): nëse WebView ka historik → `goBack()`, përndryshe mbyll WebView-in.
- Te statusi "completed" **mos e mbyll menjëherë** WebView-in — mbaje hapur me
  një overlay "Duke aktivizuar abonimin…" gjatë polling-ut.

### 4.5 Trajtimi i 402 (paywall)

Endpoint-et e mbrojtura me abonim (grupimi `/api/v1/*` përveç auth dhe checkout)
mund të kthejnë:

```json
{ "message": "Subscription required.", "subscription_status": "past_due", "redirect": "<server>/setup/payment" }
```
me status **402**. Në këtë rast: shfaq ekranin e abonimit (rrjedha 4.2).
**Vetëm roli `administrator` prej tyre gjykohet;** role të tjera (lojtarë, prindër,
trajnerë) nuk bllokohen nga ky middleware.

---

## 5. Menaxhimi i sesionit dhe siguria

- Ruaj tokenin vetëm në storage të sigurt (Keychain / Android Keystore / Expo SecureStore).
- Gjithmonë HTTPS në prod.
- Në logout: `POST /api/v1/auth/logout` (revokon tokenin server-side pastaj fshij lokalisht).
- Token-i Sanctum nuk skadon vetvetiu; trajto çdo `401` si sesion të pavlefshëm → login.
- Mos log-o tokenin, credential-in e Google, ose URL-në e firmosur.
- Përfaqëso gabimet me mesazhe të thjeshta; kodet e Google (`401/404/409`) nuk duhet të dalin si tekst teknik te përdoruesi.

---

## 6. Tabela e gabimeve të zakonshme

| HTTP | Ku | Kuptimi / veprimi |
|------|----|-------------------|
| 401 | kudo | Token i pavlefshëm/skaduar → ridrejto te login |
| 401 | google/* | ID token Google i pavlefshëm → provo përsëri ose login me email |
| 403 | login v1 | Llogari e çaktivizuar → mesazh mbështetjeje |
| 404 | google/login | S'ka llogari → kalon te signup |
| 409 | google/signup | Email ekziston → kalon te login |
| 402 | /api/v1/* | Abonim i skaduar → hap rrjedhën e pagesës |
| 422 | checkout-session | S'ka klub → njofto mbështetjen |
| 429 | auth | Shumë tentativa → prit dhe provo përsëri |

---

## 7. Checklist pranimi (acceptance criteria)

- [ ] Butoni "Vazhdo me Google" hap zgjedhësin native dhe krijon/hyn në llogari.
- [ ] Llogari e re nga Google: klub me `subscription_status = "trial"`, hyrje në dashboard.
- [ ] Email ekzistues: 409 → login automatik (pa gabim për përdoruesin).
- [ ] Tokeni ruhet i sigurt dhe përdoret te `/api/v1/auth/me`.
- [ ] Logout revokon tokenin dhe pastron storage.
- [ ] `subscription_active = false` te admin → shfaqet rrjedha e pagesës.
- [ ] `checkout-session` hapet në WebView dhe Paddle Checkout shfaqet.
- [ ] "completed" → polling → `subscription_active` bëhet `true` → WebView mbyllet.
- [ ] "closed" → mbyllje pa efekt anësor; mund të riprovohet.
- [ ] 402 nga API → ekrani i pagesës, jo gabim generik.
- [ ] Role jo-admin nuk bllokohen nga paywall-i.
- [ ] Testuar në **Paddle Sandbox** (kartë testi sipas dokumentacionit Paddle; kurrë kartë reale).

---

## 8. Pyetje të hapura (duhen përgjigje para implementimit)

1. Framework-u i app-it (React Native/Expo, Flutter, native)?
2. Domain-i i prod për API-n dhe a është i njëjtë origjina me faqen e pagesës?
3. Vendimi App Store / Google Play: WebView+Paddle (ky dokument) apo IAP?
4. Kush i krijon OAuth client-ët Android/iOS dhe kush i vendos client-ID-të në backend?
