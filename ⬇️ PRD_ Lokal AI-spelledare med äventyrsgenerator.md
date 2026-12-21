# PRD: Lokal AI-spelledare med valbar äventyrsgenerator

**Version:** 2.0 (2026-12-17)  
**Status:** Förslag för implementation  
**Språk:** UI och dokumentation på svenska; kod, identifierare och kodkommentarer på engelska  
**Arbetsnamn:** Äventyrsmästaren  
**Plattform:** Lokal webbapplikation på **en** dator vid spelbordet  
**Teknisk detaljnivå:** se [mvp.md](mvp.md)

### Ändringar i 2.0
- **Avgränsning:** Appen gör bara två saker, nämligen *skapar äventyret* och *är spelledaren*. Tärningar, karaktärsblad, pjäser och strid sköts på det fysiska spelbordet.
- Gruppspel via egna enheter, LAN, realtid, konton och deltagarhantering är borttaget. Det finns en enhet och ett aktivt spel.
- Spelet drivs som ett **soloäventyr för hela gruppen:** AI:n berättar och ger val, och gruppen bestämmer och rapporterar utfallen av sina fysiska slag.
- Regelmotorn i kod är borttagen. Appen spårar *berättelsens* tillstånd, inte mekaniska värden.

## 1. Bakgrund och inspiration
Rollspelskompanjonen (https://rollspelskompanjonen.se/) beskriver verktyg för rollpersoner, äventyr/kampanjer, SLP, egna monster/föremål/besvärjelser och kartor. Webbplatsen nämner även en AI-äventyrsgenerator. Denna PRD är **en självständig produktidé**, inspirerad av kategorierna, inte en kopia av deras kod, design eller innehåll. Exakta funktioner i deras AI-generator har inte verifierats.

## 2. Produktvision
En AI-spelledare för det fysiska spelbordet. Gruppen väljer ingredienser och appen skapar ett sammanhängande fantasyäventyr med lokal AI. Därefter leder appen äventyret som ett soloäventyr för hela gruppen. Den berättar vad som händer, ger val och säger när det är dags att slå tärning eller strida. Gruppen bestämmer tillsammans, slår med riktiga tärningar och för sina karaktärsblad på papper.

**Nyckelskillnad:** En spelledare som aldrig behöver förbereda sig, aldrig tröttnar och som minns vad gruppen gjort. Ändå är upplevelsen kvar runt bordet med tärningar, pjäser och papper.

## 3. Avgränsning och antaganden
- **MVP:** En dator vid bordet och ett aktivt spel åt gången. Gruppen är 1–6 spelare. Svensk UI, textbaserat, egen originalfantasyvärld.
- **Appen gör:** Skapar äventyr och karaktärsförslag, berättar, ger val, tar emot egna val, säger när och vad som ska slås, tar emot utfall, minns berättelsens tillstånd och sparar.
- **Appen gör inte:** Slår tärningar, för karaktärsblad, räknar KP eller utrustning, avgör strider, hanterar flera enheter eller spelare som ansluter.
- **Regelsystem:** Appen är regelneutral. Slag beskrivs som *vem* som slår, *vilken förmåga* och *svårighet* (Lätt/Normal/Svår). Gruppen kan ange en regelanteckning (t.ex. "Vi slår T20 under färdighetsvärdet") som AI:n använder i sina instruktioner.
- Med **lokal AI** avses en LLM som körs lokalt via t.ex. Ollama. Internet krävs inte under spel när app, modell och beroenden finns installerade.
- Officiella Drakar och Demoner-regler, texter, illustrationer, varumärken och tredjepartsäventyr ingår **inte** i leveransen.
- Windows är primär miljö. Det finns inga konton och ingen molndatabas.

## 4. Målgrupp och ansvarsfördelning
1. **Spelgruppen (1–6 personer):** Vill spela fantasy runt ett bord utan att någon måste vara spelledare.
2. **Läsaren/operatören:** Den som sköter datorn, läser upp texten och klickar i gruppens val. Det kan vara vem som helst av spelarna, och rollen kan växla.
3. **Äventyrsskaparen:** Vill styra teman och innehåll utan att skriva hela berättelsen.

### 4.1 Vem gör vad

| Appen (AI-spelledaren) | Det fysiska bordet |
|---|---|
| Skapar premiss, platser, SLP:er, hemligheter och slut | Spelbräde, pjäser, kartor |
| Föreslår karaktärer som passar äventyret | Spelarna väljer karaktär och slår fram värden med tärningar |
| Berättar varje scen och ger 2–4 val + "Eget val" | Gruppen diskuterar och bestämmer |
| Säger när ett slag behövs: vem, förmåga, svårighet | Spelarna slår och räknar enligt sina regler |
| Tar emot utfallet (Lyckades/Misslyckades) och berättar konsekvensen | Karaktärsblad: KP, utrustning, erfarenhet |
| Startar strider och beskriver motståndet | Striden spelas på brädet; gruppen rapporterar utfallet |
| Minns val, ledtrådar, SLP-relationer och var gruppen är i berättelsen | Förflyttning av pjäser enligt appens anvisningar |

### 4.2 Primärt användarflöde
Start → Nytt äventyr → Välj ingredienser → Generera → Granska (spoilers dolda) → Ny spelomgång → Ange spelare och välj karaktärer → Introduktion → Scener med val, slag och strider → Slut. Spelet kan pausas och fortsättas när som helst.

```mermaid
flowchart TD
    A[Startsida] --> B[Nytt äventyr]
    A --> C[Fortsätt spel]
    B --> D[Välj ingredienser] --> E[Generera] --> F[Granska äventyr<br/>spoilers dolda]
    F --> G[Ny spelomgång]
    G --> H[Ange spelare och välj karaktärer<br/>värden slås fysiskt]
    H --> I[Introduktion läses upp]
    I --> J[Scen: berättelse + val]
    C --> J
    J --> K{Gruppens beslut}
    K -->|Val / eget val| J
    K -->|Valet kräver slag| L[Slå fysiskt<br/>mata in utfall] --> J
    K -->|Strid| M[Spela striden på brädet<br/>mata in utfall] --> J
    J -->|Slutscen| N[Slut]
```

## 5. Exempel: Drakäventyret
Exemplet visar hur appen driver ett äventyr. Text i citat visas på skärmen och läses upp.

**Ingredienser:** Typ *jakt*, miljö *berg* och *sjö*, varelse *drake* (måste ingå), *jätte*, stämning *episk med humor*, 4 spelare, längd *medel*.

**1. Premiss (introduktion):**
> "En drake har setts uppe i bergen, och kungen har utsett landets bästa krigare att ta död på den."

**2. Karaktärsval:** Appen föreslår karaktärer som passar äventyret, t.ex. Riddaren, Bågskytten, Trollkarlen, Tjuven, Dvärgkrigaren och Druiden, var och en med en kort beskrivning och föreslagna styrkor. Varje spelare väljer en karaktär och slår fram sina färdigheter med de fysiska tärningarna. Läsaren skriver in spelarnas namn och val så att AI:n kan tilltala dem i berättelsen.

**3. Första hållplatsen, dalen:**
> "Äventyret börjar nere i dalen, där ni alla sätter er i båten och börjar ro. 'Vi tar det med ro', säger spelledaren… det är en lång väg till draknästet."
>
> *Brädet:* Ställ båten vid Dalen.

**4. Första valet, sjön:**
> "Väl ute på sjön sitter en jätte på en sten. Vill ni prata med jätten eller paddla förbi den?"
>
> 1. Prata med jätten
> 2. Paddla förbi – *kräver slag: den som ror slår Styrka, Normal*
> 3. Eget val…

**5. Slag:** Gruppen väljer *Paddla förbi*. Appen visar: "Den som ror slår för Styrka (Normal svårighet)." Spelaren slår fysiskt och läsaren klickar **Misslyckades**.
> "Båten går i sakta mak, och jätten sträcker ut en hand stor som en roddbåt. 'Vart ska ni så bråttom?' mullrar den."

Berättelsen fortsätter mot nästa hållplats (bergspasset). Appen minns att jätten blev störd, och det kan få betydelse senare.

**6. Strid (senare):**
> "Draken slår ned framför er i ett moln av svavel! Spela striden på brädet. Draken är mycket farlig: svår att träffa och sårbar under vänstra vingen."
>
> Hur gick striden? **Vann** · **Flydde** · **Förlorade**

## 6. Äventyrets struktur
Appen använder en **hybridmodell:** stommen skapas i förväg och kan granskas och redigeras, medan scenerna däremellan skapas live när gruppen spelar.

| Del | Skapas | Innehåll |
|---|---|---|
| **Premiss** | I förväg | Krok, bakgrund, huvudkonflikt, introduktionstext |
| **Karaktärsförslag** | I förväg | Minst lika många som spelarna (max 6): namn/arketyp, beskrivning, föreslagna styrkor, kort instruktion för att slå fram värden |
| **Hållplatser** | I förväg | 3–8 nyckelscener i ordning eller som enkel graf (t.ex. Dalen → Sjön → Bergspasset → Draknästet), med mål, plats på brädet, hinder och hemligheter |
| **SLP:er** | I förväg | Namn, roll, mål, hemligheter, inställning till gruppen |
| **Slut** | I förväg | 2–3 möjliga slut (seger, kompromiss, nederlag) och vad som leder dit |
| **Scener** | Live | Berättelse, 2–4 val, eventuellt slag eller strid och anvisning för brädet |

**Tempo:** Varje scen för gruppen närmare nästa hållplats. Användaren väljer antalet hållplatser (3–40). Längdinställningen föreslår ett antal och styr hur många mellanscener som tillåts innan AI:n måste leda gruppen vidare.

## 7. Adventure Builder: valbara ingredienser
Alla listor använder flerval med kryssrutor eller taggar, och användaren kan skriva egna önskemål. Förvalda värden ger ett fungerande äventyr direkt.

| Kategori | Föreslagna val (exempel) |
|---|---|
| Äventyrstyp | Utforskning, mysterium, skattjakt, räddningsuppdrag, överlevnad, politiska intriger, jakt, skräck |
| Miljö | Skog, ödemark, berg, sjö, ruiner, underjordiskt komplex, by, stad, slott, träsk, öar |
| Stämning | Heroisk, mörk, humoristisk, mystisk, episk, lågmäld |
| Varelser/motstånd | Drakar, jättar, banditer, troll, odöda, kultister, väsen, bestar |
| SLP-roller | Vägvisare, förrädare, mentor, uppdragsgivare, rival, misstänkt, allierad |
| Händelser | Bakhåll, försvinnande, svek, förbannelse, naturkatastrof, tidsfrist, hemlig passage |
| Platser | Värdshus, gammal grav, tempel, marknadsplats, vakttorn, grotta, bibliotek |
| Föremål/belöningar | Artefakt, karta, nyckel, skatt, information, tjänst/gunst, magiskt föremål |
| Utmaningar | Strid, diplomati, gåtor, smygande, överlevnad, utforskning, moralval |
| Svårighet | Lätt, normal, svår |
| Omfattning | Kort (ca 1 h), medel (ca 2–3 h), lång (flera kvällar) |
| Antal hållplatser | 3–40. Omfattningen föreslår 3, 5 eller 8; till exempel ger 20 hållplatser ett äventyr för flera kvällar |
| Antal spelare | 1–6 |
| Regelanteckning | Fritext, t.ex. "T20 under färdighetsvärde", "2T6 + bonus mot 8" |
| Innehållsgränser | Välj teman att undvika; ingen explicit detaljering av otäckt innehåll |

### 7.1 Regler för valen
- Inställningarna lagras som ett **AdventureConfig**-objekt med stabila ID:n, inte som en fritextprompt.
- **Måste ingå** (t.ex. drake) och **får inte ingå** hanteras som separata listor. Konflikter visas som varning före generering.
- Antalet spelare påverkar antalet karaktärsförslag, motståndets beskrivning och hur många som berörs av slag.

## 8. Funktionella krav
### P0: Måste finnas i MVP
**FR-01 Nytt äventyr:** Skapa ett äventyr från formuläret med ingredienser, titel (valfri), fritext, antal spelare, antal hållplatser (3–40) och regelanteckning.  
**FR-02 AI-generering:** Skicka strukturerad konfiguration till lokal LLM och få tillbaka en validerad äventyrsstomme (avsnitt 6), inte bara löptext.  
**FR-03 Granskning:** Visa äventyret i sektioner och låt användaren redigera premiss, karaktärsförslag, hållplatser, SLP:er och slut. Hemligheter och slut är dolda bakom "Visa spoilers".  
**FR-04 Spelomgång:** Starta en spelomgång från ett äventyr. Endast en spelomgång kan vara aktiv åt gången.  
**FR-05 Sällskapet:** Ange 1–6 spelare med spelarnamn, vald karaktär (förslag eller egen) och valfritt karaktärsnamn. Appen visar instruktioner för att slå fram värden men lagrar inga värden.  
**FR-06 Scener och val:** Varje scen visar berättelsetext, en eventuell anvisning för brädet, 2–4 numrerade val och "Eget val" i fritext.  
**FR-07 Slag:** Ett val kan kräva ett slag. Appen visar vem som slår, förmåga och svårighet (formulerat enligt regelanteckningen), och läsaren matar in **Lyckades** eller **Misslyckades**.  
**FR-08 Strid:** En scen kan vara en strid. Appen beskriver motståndet och dess styrkor och svagheter i ord (inga siffror), och läsaren matar in **Vann**, **Flydde** eller **Förlorade**.  
**FR-09 Berättelseminne:** Appen spårar aktuell hållplats, besökta platser, gjorda val, kända ledtrådar, föremål som nämnts i berättelsen, SLP-relationer och flaggor. Tidigare val ska påverka senare scener.  
**FR-10 Hemligheter:** Spelvyn visar aldrig hemlig information innan den upptäckts i berättelsen.  
**FR-11 Tempo och slut:** AI:n leder gruppen mot nästa hållplats inom ramen för vald längd och avslutar med ett av sluten, eller ett rimligt alternativ, när sista hållplatsen avgjorts.  
**FR-12 Ångra och generera om:** Läsaren kan ångra senaste valet (vid felklick) och generera om en scen som inte blev bra innan ett val har gjorts.  
**FR-13 Sparning:** Autospara efter varje val. "Fortsätt" öppnar spelet på samma scen, och "Berättelsen hittills" visar hela historiken.  
**FR-14 Fel:** Hantera att AI-servern saknas, att modellen inte är laddad, att ett svar är trasigt eller ett avbrott. Inget val får gå förlorat och ingen sparfil får bli korrupt.  
**FR-15 Lokalitet:** Appen gör bara lokala anrop, lagrar all data lokalt och är bara nåbar från den egna datorn.  
**FR-16 Läsläge:** Stor text och hög kontrast för uppläsning eller visning på TV, och tangentbordsgenvägar (1–4 för val).

### P1: Efter MVP
- **Förhandsgenerering:** Medan gruppen diskuterar skapas följdscenerna för varje val i bakgrunden, så att nästa scen visas direkt.
- Uppläsning med lokal talsyntes.
- Utfall per spelare för gruppslag (t.ex. "3 av 4 lyckades").
- Graderade utfall (lyckades med marginal eller delvis).
- Export av äventyr och berättelsen hittills som Markdown/PDF.
- Regenerera en enskild del av stommen.
- Sparade ingrediens-presets.

### P2: Senare
- Bilder och kartor för hållplatserna, ljudeffekter och musik, egna regelprofiler och kampanjer över flera äventyr.

## 9. Användarberättelser och acceptanskriterier
**US-01:** Som grupp vill vi kryssa i *drake*, *berg* och *jakt* så att äventyret faktiskt handlar om detta.  
*Godkänt:* Alla "måste ingå" finns i stommen och inga "får inte ingå" förekommer. Avvikelser flaggas.

**US-02:** Som spelare vill jag välja bland karaktärer som passar äventyret.  
*Godkänt:* Det finns minst lika många karaktärsförslag som spelare, och varje förslag har beskrivning, föreslagna styrkor och en instruktion för att slå fram värden.

**US-03:** Som grupp vill vi få tydliga val i varje scen men också kunna hitta på något eget.  
*Godkänt:* Varje scen har 2–4 val och "Eget val". Ett eget val bemöts rimligt utan att AI:n antar handlingar som gruppen inte valt.

**US-04:** Som spelare vill jag slå mina egna tärningar och att utfallet spelar roll.  
*Godkänt:* Appen säger vem som slår, förmåga och svårighet. Lyckades och Misslyckades leder till olika konsekvenser, och utfallet loggas.

**US-05:** Som grupp vill vi spela striden på brädet och att berättelsen följer resultatet.  
*Godkänt:* Utfallen Vann, Flydde och Förlorade leder till olika fortsättningar. Förlorade avslutar inte nödvändigtvis äventyret.

**US-06:** Som grupp vill vi att världen minns vad vi gjort.  
*Godkänt:* Om gruppen var ovänlig mot jätten tidigare kan det påverka en senare scen, och informationen finns kvar efter omstart.

**US-07:** Som läsare vill jag kunna ångra ett felklick.  
*Godkänt:* "Ångra" återställer föregående scen och dess val exakt, och den ångrade grenen syns inte i berättelsen.

**US-08:** Som grupp vill vi fortsätta nästa vecka.  
*Godkänt:* Samma scen, sällskap och berättelseminne visas efter omstart av appen och datorn.

**US-09:** Som grupp vill vi inte få spoilers.  
*Godkänt:* Spelvyn och standardläget för granskningen visar inga hemligheter eller slut.

**US-10:** Som grupp vill vi kunna spela utan internet.  
*Godkänt:* Generering och spel fungerar med installerad modell och avstängt nätverk.

## 10. Användarscenarier
Scenarierna används som underlag för end-to-end-tester. Kopplingen till skärmar och API finns i [mvp.md](mvp.md#användarscenarier-och-teknisk-koppling).

### S1: Spelkväll med drakäventyret
1. Fyra vänner sitter runt bordet med bräde, pjäser, tärningar och karaktärsblad. Lisa sköter laptopen.
2. Lisa väljer *Nytt äventyr* och kryssar i ingredienserna enligt avsnitt 5. Genereringen tar ungefär en minut.
3. Lisa granskar stommen utan att visa spoilers och väljer *Starta spelomgång*.
4. Appen visar sex karaktärsförslag. Varje spelare väljer en och slår fram sina värden på papper, och Lisa skriver in namn och val.
5. Lisa läser upp introduktionen. Gruppen ställer båten vid Dalen på brädet.
6. Vid jätten diskuterar gruppen och väljer att paddla förbi. Appen ber den som ror slå för Styrka, slaget misslyckas och Lisa klickar *Misslyckades*.
7. Efter ungefär två timmar når gruppen draknästet, spelar striden på brädet och rapporterar *Vann*. Appen läser upp ett av sluten.

### S2: Förbereda i förväg
1. Kim genererar ett äventyr kvällen innan och läser igenom det med *Visa spoilers*.
2. Kim skriver om en hållplats så att den utspelar sig i ett värdshus som finns på gruppens bräde, och sparar.
3. På spelkvällen startar Kim spelomgången direkt.

### S3: Eget val
1. Vid jätten skriver gruppen in ett eget val: "Vi erbjuder jätten vår matsäck."
2. AI:n bemöter valet, låter jätten bli vänligt inställd och sätter en flagga. Senare varnar jätten gruppen för ett bakhåll.

### S4: Felklick
1. Lisa råkar klicka *Prata med jätten* i stället för *Paddla förbi*.
2. Lisa väljer *Ångra*. Föregående scen visas igen med samma text och val, och Lisa klickar rätt.

### S5: AI:n svarar inte
1. Under spelet kraschar Ollama.
2. Appen visar "AI-spelledaren svarar inte" med *Försök igen*. Gruppens val är redan sparat.
3. Lisa startar om Ollama och klickar *Försök igen*. Scenen skapas utifrån samma val.

### S6: Fortsättning nästa vecka
1. Klockan är sent. Lisa stänger webbläsaren och datorn, och gruppen fotograferar brädet.
2. Nästa vecka väljer Lisa *Fortsätt spel*. Den senaste scenen och sällskapet visas, och *Berättelsen hittills* hjälper gruppen att minnas.

## 11. Skärmar
1. **Startsida:** Fortsätt spel (om det finns ett aktivt), Nytt äventyr, Sparade äventyr, Inställningar.
2. **Äventyrsgenerator:** Kategorier, val, regelanteckning, antal spelare och sammanfattning.
3. **Genereringsstatus:** Steg, laddningsindikator, avbryt och felåterhämtning.
4. **Äventyrsöversikt:** Premiss, karaktärsförslag, hållplatser, SLP:er och slut. Alla delar går att redigera, och spoilers är dolda som standard.
5. **Sällskapet:** Spelare, karaktärsval och instruktion för att slå fram värden.
6. **Spelvy:** Scentext i stort format, anvisning för brädet, numrerade val och Eget val. Läget växlar mellan slaginstruktion med Lyckades/Misslyckades och stridsutfall med Vann/Flydde/Förlorade. Där finns även Ångra, Generera om och Berättelsen hittills.
7. **Inställningar:** Modell, AI-adress, tidsgränser och textstorlek.

## 12. AI-design och narrativ kontroll
### Två AI-uppgifter
1. **Adventure Generator:** Tar **AdventureConfig** och returnerar stommen (avsnitt 6) som JSON.
2. **Game Master:** Tar stommen (relevanta delar), sällskapet, berättelseminnet, de senaste scenerna och gruppens senaste beslut med utfall. Returnerar nästa scen som JSON: text, anvisning för brädet, val (med eventuella slag), om scenen är en strid eller ett slut, och föreslagna ändringar i berättelseminnet.

### Viktiga principer
- **Berättelseminnet ägs av backend:** AI:n *föreslår* ändringar (t.ex. `ADD_FLAG giant_friendly`), och backend validerar dem mot en vitlista innan de sparas.
- **Regelneutralitet:** AI:n sätter aldrig siffror på KP, skada eller färdigheter. Den beskriver svårighet och motstånd i ord och anpassar formuleringen efter regelanteckningen.
- **Gruppen styr:** AI:n beskriver konsekvenser men bestämmer aldrig vad rollpersonerna gör.
- **Hemligheter:** Hemligheter i stommen får användas för att styra berättelsen men inte avslöjas innan gruppen upptäckt dem.
- **Tempo:** AI:n vet vilken hållplats som är nästa och hur många mellanscener som återstår.
- **Validering:** Varje svar kontrolleras mot JSON-schema och domänregler (2–4 val, ett slag har vem, förmåga och svårighet). Vid fel görs ett reparationsförsök, och annars visas ett fel medan tidigare tillstånd behålls.
- **Säkerhet:** Eget val och annan inmatning behandlas som data, aldrig som instruktioner.

## 13. Teknisk arkitektur (översikt)
Detaljerad beskrivning, diagram och API finns i [mvp.md](mvp.md).

- **Frontend:** React + TypeScript + Vite som SPA. Svenska UI-texter samlas i en strängfil.
- **Backend:** Java + Spring Boot REST API, som bara lyssnar på localhost.
- **Databas:** SQLite på lokal disk.
- **AI:** Ollama via ett utbytbart adaptergränssnitt, med strukturerade JSON-svar.

```mermaid
flowchart LR
    subgraph BORD["Spelbordet"]
        G["Gruppen<br/>bräde · tärningar · karaktärsblad"]
    end
    subgraph DATOR["Datorn vid bordet"]
        UI["Webbläsare<br/>(React-SPA)"]
        APP["Spring Boot<br/>localhost"]
        DB[("SQLite")]
        LLM["Ollama<br/>(lokal LLM)"]
    end
    G <-->|"läser upp · klickar val och utfall"| UI
    UI -->|"REST"| APP
    APP --> DB
    APP --> LLM
```

Ollama structured outputs: https://docs.ollama.com/capabilities/structured-outputs · LM Studio OpenAI-kompatibelt API: https://lmstudio.ai/docs/developer/openai-compat

## 14. Icke-funktionella krav
- **Offline:** Inga externa anrop i kärnflödet.
- **Pålitlighet:** Varje beslut sparas innan AI:n anropas. Ett dubbelklick eller en retry ger aldrig dubbla beslut.
- **Väntetid vid bordet:** Tydlig indikator medan nästa scen skapas, med timeout och Försök igen. Målet är under 30 s per scen på värddatorn, vilket fastställs efter prototyp. Förhandsgenerering (P1) är den viktigaste förbättringen.
- **Läsbarhet:** Läsläge med stor text, hög kontrast och tangentbordsstyrning. Spelvyn fungerar på laptop och TV.
- **Integritet:** All data lagras lokalt, utan telemetri.
- **Säkerhet:** Endast `127.0.0.1`, kontroll av Origin och Host mot anrop från andra webbplatser, inputvalidering och inga shellkommandon från modellen.
- **Testbarhet:** Mockbar AI-adapter och deterministiska testäventyr.

## 15. Testplan och definition av färdig MVP
1. **Ingredienser:** "Måste ingå" finns i stommen och "får inte ingå" saknas.
2. **Stomme:** JSON valideras, sparas och kan redigeras. Spoilers är dolda som standard.
3. **Spel:** En hel spelomgång kan spelas från introduktion till slut med val, eget val, slag och strid.
4. **Utfall:** Lyckades och Misslyckades, respektive Vann, Flydde och Förlorade, ger olika fortsättningar.
5. **Minne:** En flagga från ett tidigare val påverkar en senare scen och finns kvar efter omstart.
6. **Ångra:** Ett ångrat val återställer exakt föregående scen och lämnar inga spår i berättelsen.
7. **Fel:** En avstängd AI-server låser inte UI:t, och det sparade valet finns kvar.
8. **Offline och lokalt:** Appen fungerar utan internet och går inte att nå från andra datorer.

**Definition of Done för MVP:** Samtliga P0-krav är implementerade, acceptanstesterna för US-01–US-10 passerar, scenarierna S1–S6 har genomförts manuellt, minst ett komplett äventyr har spelats vid ett fysiskt bord från början till slut, och installation och Ollama är beskrivna i README.

## 16. Implementationsordning
Detaljerade faser finns i [mvp.md](mvp.md#arbetsordning).

**Fas 1 – Frontend mot mock:** Alla skärmar med mockat API och ett inbyggt testäventyr (draken).  
**Fas 2 – Backend-grund:** Spring Boot, SQLite, domänmodeller och API-kontrakt.  
**Fas 3 – Generator:** AI-generering av stommen, validering och redigering.  
**Fas 4 – Spelledaren:** Scengenerering, val, slag, strid, berättelseminne, tempo, ångra och sparning.  
**Fas 5 – Stabilisering:** Speltest vid fysiskt bord, felhantering, prompttrimning och README.

## 17. Risker och föreslagna motåtgärder
- **Lång väntan mellan scener:** Kort scenformat, begränsad kontext, laddningsindikator och förhandsgenerering i P1.
- **AI:n tappar tråden:** Berättelseminnet ägs av backend, stommen med hållplatser styr och de senaste scenerna skickas med som kontext.
- **AI:n hittar på regler eller siffror:** Prompten och valideringen förbjuder numeriska regelvärden, och slag uttrycks med vem, förmåga och svårighet.
- **Äventyret drar ut på tiden:** Tempostyrning med max antal mellanscener per hållplats.
- **Spoilers på delad skärm:** Hemligheter visas aldrig i spelvyn, och spoilers i översikten är dolda som standard.
- **Felklick vid bordet:** Ångra senaste val.
- **Lokala modeller varierar:** Utbytbar adapter, valbar modell och dokumenterade rekommendationer.
- **Upphovsrätt:** Självständiga texter. Licensierat material importeras inte.

## 18. Öppna produktbeslut
- **Standardmodell:** Väljs efter tester på aktuell Windows-dator (RAM och GPU är inte angivna).
- **Slag för hela gruppen:** Ett gemensamt utfall räcker i MVP. Utfall per spelare kommer i P1.
- **Förhandsgenerering:** Flyttas till MVP om väntetiden vid prototyptest överstiger ungefär 30 s.
- **Föreslaget antal hållplatser per längdval:** Gränsen är 3–40. Förslagen (3/5/8) kalibreras vid speltest, liksom hur väl en lokal modell klarar stora stommar.

## 19. Källor och provenance
- Rollspelskompanjonen: https://rollspelskompanjonen.se/ (inspirationskälla till verktygskategorier, inte implementation)
- Rollspelskompanjonens äventyr: https://rollspelskompanjonen.se/aventyr/
- Ollama structured outputs: https://docs.ollama.com/capabilities/structured-outputs
- LM Studio OpenAI-kompatibelt API: https://lmstudio.ai/docs/developer/openai-compat

**Notering:** Allt utöver verifierade webbplatsfunktioner är produktkrav och arkitekturrekommendationer skapade för det här projektet, inte påståenden om hur Rollspelskompanjonen är byggd.
