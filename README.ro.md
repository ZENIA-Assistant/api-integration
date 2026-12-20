# Integrarea API ZENIA — exemple end-to-end

Exemple de integrare a platformei **ZENIA — chatbot AI, agenți AI și Advanced RAG** în aplicații SaaS, CRM, site-uri și portaluri de suport. Repository-ul conține exemple pentru aplicația client, nu codul intern al platformei.

[ZENIA](https://buildbot.ro/) · [Documentația API în română](https://buildbot.ro/docs/api-access) · [Documentația completă a exemplelor în engleză](README.md)

![ZENIA AI Platform](assets/git_repo.png)

## Pornire rapidă

Ai nevoie de Node.js 22+, un plan ZENIA cu API Access, un domeniu indexat în workspace și o cheie creată în Account → API Access.

```powershell
git clone https://github.com/ZENIA-ASSISTANT/api-integration.git
cd api-integration
Copy-Item .env.example .env
```

Completează `ZENIA_API_KEY` și `ZENIA_DOMAIN` în fișierul local `.env`. Pentru conversațiile native, cheia trebuie să aibă scope-urile `chat:read` și `chat:write`.

```powershell
npm test
npm run check
npm run demo
```

Deschide http://127.0.0.1:8080. Poți întreba, continua conversația, încărca istoricul și începe o conversație nouă. Cheia și identificatorul privat al participantului rămân în backend. Mesajele efective pot consuma cota planului; testele offline nu apelează serviciul AI. Pentru realtime și preluare de către operator, exemplul separat este descris în README-ul principal.

Demo-ul rulează doar local și păstrează starea în memorie. Pentru producție, integrează autentificarea, stocarea persistentă a participanților și a operațiunilor, HTTPS și limitarea cererilor în backend-ul tău.

## Documentație oficială

- [API Access](https://buildbot.ro/docs/api-access)
- [Advanced RAG și identitatea semantică a afacerii](https://buildbot.ro/docs/advanced-rag-business-identity)
- [Agenți AI](https://buildbot.ro/ai-agents)
- [Planuri comerciale](https://buildbot.ro/pricing)
