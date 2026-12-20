# ZENIA — API pentru chatbot AI și agenți AI | Exemple de integrare end-to-end

Integrează **ZENIA** în site-ul tău, aplicația SaaS, CRM, portalul de suport clienți sau aplicația internă a companiei.

Acest repository demonstrează cum poți conecta o interfață de chat personalizată la API-ul REST ZENIA, genera răspunsuri fundamentate pe sursele de cunoștințe indexate, continua conversațiile existente, obține citări și conecta vizitatorii cu operatorii umani.

[Platforma ZENIA](https://buildbot.ro/) · [Documentație API](https://buildbot.ro/docs/api-access) · [Agenți AI](https://buildbot.ro/ai-agents) · [Advanced RAG și identitatea afacerii](https://buildbot.ro/docs/advanced-rag-business-identity) · [English](README.md)

## Exemplu de integrare API

Interfață de chat AI personalizată, integrată prin API-ul REST ZENIA,
care utilizează baza de cunoștințe indexată a platformei PROVEN.

![Exemplu de integrare API ZENIA](assets/git_repo_ro.png)

## Ce este ZENIA?

ZENIA este o platformă de chatbot AI și agenți AI destinată automatizării suportului pentru clienți, vânzărilor și accesului la informațiile unei afaceri.

Tehnologia **Advanced Retrieval-Augmented Generation (Advanced RAG)** utilizează conținutul site-urilor indexate și sursele de cunoștințe disponibile pentru a furniza răspunsuri relevante, adaptate contextului conversațional.

ZENIA suportă și fluxuri **Human-in-the-Loop**, prin care un operator uman poate prelua o conversație și poate returna ulterior controlul inteligenței artificiale.

Acest repository conține **exemple de integrare pentru aplicații client**, nu codul sursă intern al platformei ZENIA sau un model AI independent.

Exemplele utilizează API-ul nativ documentat al platformei și nu necesită o cheie API proprie pentru furnizorul modelului AI.

## Ce demonstrează acest repository

| Exemplu | Funcționalități |
| --- | --- |
| [Verificarea accesului API](examples/check.mjs) | Autentificare Bearer, permisiuni, domeniu indexat și consum curent |
| [Backend pentru conversații native](lib/zenia.mjs) | Client REST server-side, identificator privat al participantului, continuitatea conversației și recuperarea operațiunilor |
| [Integrare web end-to-end](examples/web/) | Interfață chat personalizată, răspunsuri AI, citări, istoric, conversații noi și recuperarea mesajelor cu rezultat incert |
| [Realtime și Human Handoff](examples/realtime/) | Socket.IO server-side, abonare la conversații, reconectare, solicitarea și anularea intervenției unui operator, revenirea la AI |
| [Teste end-to-end offline](tests/e2e.test.mjs) | API simulat, backend web, întrebări de continuare, arhive, izolarea participanților și recuperarea răspunsurilor pierdute |

## Arhitectura integrării

```mermaid
flowchart LR
    A["Aplicație client / Interfață chat"] --> B["Backend-ul aplicației"]
    B -->|"REST API"| C["ZENIA"]
    B <-->|"Socket.IO realtime (opțional)"| C
    C --> D["Surse de cunoștințe / Advanced RAG"]
    C <-->|"Human Handoff"| E["Dashboard operator ZENIA"]
```

Cheia API și identificatorul privat al participantului anonim rămân exclusiv în **backend-ul aplicației tale**, niciodată în codul JavaScript livrat browserului sau în aplicația mobilă.

ZENIA rezolvă domeniul indexat, configurația retrieval și autorizarea accesului.

Backend-ul aplicației tale gestionează asocierea dintre utilizatorul autentificat, identificatorul privat al participantului și identificatorii conversațiilor.

## Pornire rapidă: integrarea chatbotului AI end-to-end

### 1. Cerințe

- Un [abonament ZENIA](https://buildbot.ro/pricing) care include acces API.
- Un domeniu indexat în workspace-ul tău.
- O cheie API creată în secțiunea **Cont → API Access**.
- Node.js 22 sau o versiune mai nouă.

Creează o cheie API cu permisiunile `chat:write` și `chat:read` pentru exemplul de conversații native.

Opțional, adaugă permisiunile `workspace:read`, `domains:read` și `usage:read` pentru verificarea integrării.

Funcționalitățile Realtime și Human Handoff necesită accesul corespunzător în planul comercial.

### 2. Configurarea integrării

```bash
git clone https://github.com/ZENIA-ASSISTANT/api-integration.git
cd api-integration
cp .env.example .env
```

În Windows PowerShell, poți utiliza:

```powershell
Copy-Item .env.example .env
```

Editează fișierul local `.env`:

```dotenv
ZENIA_API_KEY=YOUR_API_KEY
ZENIA_DOMAIN=your-indexed-domain.example
ZENIA_API_BASE_URL=https://buildbot.ro/api/v1
ZENIA_LOCALE=ro
PORT=8080
```

Înlocuiește domeniul demonstrativ cu hostname-ul domeniului indexat în workspace-ul tău.

Nu publica cheia API reală sau identificatorii privați ai participanților. Repository-ul exclude fișierele locale de configurare care conțin credențiale.

### 3. Verificarea conectivității

```bash
npm run check
```

Verificările utilizează endpoint-uri de citire și nu transmit mesaje către serviciul AI.

Permisiunile opționale care lipsesc sunt raportate ca verificări omise.

### 4. Pornirea integrării de chat

```bash
npm run demo
```

Deschide **http://127.0.0.1:8080**.

1. Adresează o întrebare despre domeniul indexat.
2. Adresează o întrebare de continuare care depinde de răspunsul anterior.
3. Încarcă istoricul conversației persistate.
4. Începe o conversație nouă și verifică separarea acesteia de conversația anterioară.
5. Dacă o operațiune este în așteptare, utilizează **Retry pending message**, în loc să retransmiți aceeași întrebare ca operațiune nouă.

Identificatorul privat al participantului și identificatorul conversației native sunt gestionate de backend.

Exemplul rulează exclusiv local, păstrează starea participanților în memorie și nu expune credențialele serverului către browser.

Mesajele efective pot consuma cota planului comercial. **La pornirea aplicației nu sunt efectuate automat apeluri AI.**

## REST API nativ: primul mesaj și continuarea conversației

URL de bază:

`https://buildbot.ro/api/v1`

API-ul pentru conversații native transmite o întrebare împreună cu un identificator unic al operațiunii, generat de client, și identificatorul privat al participantului.

API-ul returnează o referință de conversație generată de server.

```http
POST /api/v1/chat/native/messages
Authorization: Bearer YOUR_API_KEY
x-zenia-anonymous-subject: YOUR_PRIVATE_SUBJECT
Content-Type: application/json
```

Exemplu de cerere:

```json
{
  "domain": "your-indexed-domain.example",
  "message": "Ce servicii oferiți?",
  "clientMessageId": "unique-operation-id",
  "locale": "ro"
}
```

Pentru primul mesaj, nu transmite `sessionId`.

Pentru o întrebare de continuare, utilizează identificatorul `sessionId` returnat de server și un identificator nou al operațiunii.

### Exemplu Node.js

[Clientul REST inclus](lib/zenia.mjs) gestionează aceste detalii:

```js
import { ZeniaClient, NativeConversation } from './lib/zenia.mjs';

const chat = new NativeConversation(new ZeniaClient());
const first = await chat.send('Ce servicii oferiți?');

if (first.status === 'completed') {
  console.log(first.message.reply);
  console.log(first.message.citations);

  const followUp = await chat.send(
    'Îmi puteți oferi mai multe detalii despre aceste servicii?'
  );

  if (followUp.status === 'completed') {
    console.log(followUp.message.reply);
  }
}
```

Păstrează câte o instanță `NativeConversation` pentru fiecare participant și conversație. Nu partaja aceeași instanță între utilizatori.

Exemplul utilizează Node.js fără un framework de interfață sau un SDK extern.

### Gestionarea răspunsurilor HTTP

| Răspuns | Comportamentul integrării |
| --- | --- |
| 200 / `completed` | Citește `message.reply`, citările opționale și metadatele disponibile; păstrează referința conversației |
| 202 / `pending` | Execuția nu este confirmată ca finalizată. Recuperează rezultatul printr-o reîncercare explicită a aceleiași operațiuni sau prin citirea autorizată a arhivei |
| 202 / `operator` | Mesajul vizitatorului aparține unei conversații gestionate de operator; nu solicita un răspuns AI pentru aceeași operațiune |
| 429 / `PLAN_LIMIT_REACHED` | Respectă limita de mesaje a planului comercial |
| 429 / `RATE_LIMITED` | Respectă limitarea solicitărilor și eventualul header `Retry-After`; nu genera o operațiune nouă pentru a ocoli limita |
| 401 / 403 | Verifică autentificarea, permisiunile și drepturile de acces curente |
| 409 | Verifică operațiunile aflate în conflict sau încă în execuție |
| 502 / `CHAT_EXECUTION_FAILED` | Execuția respectivă a eșuat definitiv; nu o retransmite ca fiind aceeași operațiune |

Deconectarea unui socket sau expirarea unui timeout HTTP nu demonstrează că execuția AI a eșuat.

Păstrează identificatorul participantului, corpul cererii originale și identificatorul operațiunii pentru recuperarea sigură a rezultatului.

Dacă primul răspuns a fost pierdut înainte de obținerea identificatorului conversației, retransmite aceeași cerere inițială, fără `sessionId`.

## Endpoint-uri API

Căile sunt relative la URL-ul de bază al API-ului.

| Metodă | Endpoint | Permisiune |
| --- | --- | --- |
| GET | `/` | Orice cheie API validă |
| GET | `/workspace` | `workspace:read` |
| GET | `/domains` | `domains:read` |
| GET | `/domains/:hostname` | `domains:read` |
| GET | `/usage/current` | `usage:read` |
| GET | `/usage/history` | `analytics:read` și acces conform planului |
| POST | `/chat/native/messages` | `chat:write` |
| GET | `/domains/:hostname/chat/native/sessions` | `chat:read` |
| GET | `/domains/:hostname/chat/native/sessions/:sessionReference` | `chat:read` |

Solicitările pentru conversații native și arhive necesită suplimentar identificatorul privat `x-zenia-anonymous-subject`.

Utilizează cursorul opac returnat de API pentru paginarea conversațiilor.

Pentru încărcarea mesajelor individuale, utilizează `afterSequence` și `nextSequence` atunci când `hasMore` este `true`.

API-ul sincron existent `POST /chat/messages` și arhiva sa sunt descrise în [documentația API Access](https://buildbot.ro/docs/api-access).

Păstrează identificatorii conversațiilor acestui API separat de cei ai API-ului nativ.

## Integrare cu Python, PHP, .NET, Java și alte aplicații

ZENIA expune un API HTTP standard.

Un serviciu Python, o aplicație PHP, un backend .NET, o aplicație Java, un conector CRM sau o platformă de automatizare poate utiliza același contract API.

Apelurile REST server-to-server nu necesită un SDK frontend proprietar.

### Exemplu PowerShell

Verificarea autentificării utilizând cheia API configurată într-o variabilă de mediu:

```powershell
$Headers = @{ Authorization = "Bearer $env:ZENIA_API_KEY" }
Invoke-RestMethod -Uri "https://buildbot.ro/api/v1/" -Headers $Headers
```

### Exemplu Python

Verificarea accesului API fără transmiterea unui mesaj AI:

```python
import os
import urllib.request
import json

request = urllib.request.Request(
    "https://buildbot.ro/api/v1/",
    headers={
        "Authorization": "Bearer " + os.environ["ZENIA_API_KEY"]
    }
)

with urllib.request.urlopen(request, timeout=30) as response:
    print("API authenticated:", json.load(response)["ok"])
```

## Chat AI în timp real și Human Handoff

Pentru o aplicație de help desk, live chat sau suport pentru clienți, păstrează același identificator privat al participantului nativ și abonează backend-ul la conversație prin Socket.IO.

Mesajele sunt transmise în continuare prin endpoint-ul REST nativ, iar canalul realtime furnizează actualizări ale istoricului și ale stării de control al conversației.

După acceptarea unei solicitări de către un operator în dashboard-ul ZENIA, mesajele vizitatorului sunt direcționate către conversația gestionată de operator.

Vizitatorul poate reveni la AI utilizând versiunea curentă a stării de control, atunci când acest lucru este autorizat.

### Pornirea exemplului realtime

```bash
npm ci --prefix examples/realtime
npm run realtime
```

Comenzi disponibile:

| Comandă | Funcționalitate |
| --- | --- |
| Mesaj text | Creează sau continuă o conversație nativă |
| `/history` | Recuperează explicit istoricul conversației |
| `/retry` | Recuperează aceeași operațiune aflată în așteptare |
| `/handoff` | Solicită intervenția unui operator uman cu acordul vizitatorului |
| `/cancel` | Anulează o solicitare de intervenție aflată în așteptare |
| `/resume` | Returnează controlul către AI, atunci când este autorizat |
| `/quit` | Închide conexiunea |

Clientul realtime se conectează server-side la namespace-ul Socket.IO `/api-chat`, utilizând transport WebSocket și autentificarea asociată domeniului și participantului.

La reconectare, abonarea la conversație este restaurată utilizând ultima secvență aplicată.

Operatorul răspunde din dashboard-ul ZENIA autentificat. Nu implementa acțiuni de operator utilizând cheia API a vizitatorului.

Consultă [documentația completă a evenimentelor realtime](https://buildbot.ro/docs/api-access).

Demo-ul web utilizează recuperarea explicită a istoricului prin REST. Exemplul separat din terminal demonstrează actualizările realtime, fără să reprezinte un portal complet de suport în producție sau o interfață completă pentru operatori.

## Verificarea integrării end-to-end offline

```bash
npm test
```

Testele utilizează un API local simulat și backend-ul real al exemplului de integrare.

Sunt verificate:

- Continuitatea conversațiilor.
- Întrebările de continuare.
- Istoricul paginat.
- Izolarea participanților.
- Separarea conversațiilor noi.
- Păstrarea identificatorilor operațiunilor.
- Recuperarea unui răspuns pierdut.
- Reutilizarea aceleiași operațiuni în cazul unei reîncercări.
- Respingerea solicitărilor cross-origin neautorizate.

**Testele offline nu contactează platforma ZENIA și nu efectuează apeluri AI.**

Testele live necesită un workspace eligibil și credențiale private proprii.

Trecerea testelor offline nu certifică funcționarea API-ului live, calitatea răspunsurilor AI sau latența execuției reale.

## Securitate și integrare în producție

- Păstrează cheile API și identificatorii privați ai participanților în backend-ul de încredere, asociați utilizatorilor autentificați.
- Nu accepta identificatorul privat sau identificatorul conversației altui participant din date de intrare neautorizate.
- Înlocuiește stocarea în memorie a demo-ului local cu mecanismele persistente și autentificate de gestionare a sesiunilor aplicației tale.
- Păstrează identificatorii operațiunilor aflate în așteptare și între repornirile backend-ului.
- Utilizează autentificare, HTTPS, cookie-uri securizate, limitarea solicitărilor și controlul accesului înainte de expunerea publică a backend-ului.
- Gestionează operațiunile aflate în așteptare sau eșuate fără a genera automat cereri duplicate.
- Utilizează exclusiv permisiunile necesare integrării.
- Revocă și înlocuiește cheile API expuse accidental.
- Recepționarea unui eveniment realtime de către backend nu demonstrează că utilizatorul a citit mesajul. Transmite confirmările de citire sau livrare numai după acțiunea efectivă a destinatarului.
- Afișează răspunsurile AI ca date neîncrezute și validează URL-urile citărilor.
- Nu expune credențialele interne ale platformei sau ale furnizorilor AI.
- Consultă documentația oficială pentru funcționalitățile disponibile în planul comercial și comportamentul curent al API-ului.

## Documentație oficială ZENIA

- [Platforma ZENIA — chatbot AI pentru afaceri](https://buildbot.ro/)
- [Agenți AI pentru companii](https://buildbot.ro/ai-agents)
- [Advanced RAG și identitatea semantică a afacerii](https://buildbot.ro/docs/advanced-rag-business-identity)
- [Documentație API și integrare](https://buildbot.ro/docs/api-access)
- [Planuri comerciale și prețuri](https://buildbot.ro/pricing)

## Concluzie

Acest repository conține exemple de integrare care pot fi executate independent pentru conectarea aplicațiilor externe la platforma ZENIA.

Integrarea combină API REST, conversații persistente, citări, Advanced RAG, comunicare realtime și Human Handoff, permițând dezvoltatorilor să construiască propriile interfețe și fluxuri de suport pentru clienți.

[Descoperă platforma ZENIA](https://buildbot.ro/)
