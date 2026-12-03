# AI-200 Academy

Persoonlijke oefenomgeving voor Microsoft AI-200. De examengids, gecontroleerd op 3 december 2026, bepaalt de 27 doelstellingen. De proefexamens zijn origineel, niet van Microsoft, en gebruiken een timer van 120 minuten.

## Lokaal gebruiken (Python + SQLite)

Start in `academy/` vanaf de repository-root. Bouw bij een schone checkout één keer de frontend met Node 24 en npm:

```sh
npm ci
npm run build
```

Node is na het bouwen niet nodig bij het studeren. Gebruik Python 3.12 zoals in CI.

**Windows PowerShell**

```powershell
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe server.py
```

**Linux en macOS**

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python server.py
```

Open `http://127.0.0.1:8765/` in je eigen browser. `SQLite verbonden` betekent dat de browser met de lokale backend praat. De database staat standaard op `~/.ai200-academy/progress.sqlite3`. Gebruik `--db` voor een afgeschermde eigen locatie en `--port` als 8765 bezet is. Stop de server met Ctrl-C. Het is een lokale single-user app: niet blootstellen aan je LAN of het internet.

Migreer bestaande voortgang vanuit de privésite via **Progress → Exporteer voortgang** en importeer de JSON in de lokale app. Het zijn verschillende origins, dus er is geen automatische overdracht of online synchronisatie. Bij een conflicterende wijziging kiest de gebruiker welke kopie behouden blijft; dit vervangt bewust één versie, niet een automatische merge. Een browserkopie blijft beschikbaar bij tijdelijke uitval.

## Werken aan de code

```sh
npm ci
npm run typecheck
npm run lint
npm test
npm run build
python3 -m unittest discover -s tests -v
python3 -m mypy --strict server.py tests/test_backend.py
```

Node 24 kan de TypeScript-unit-tests direct laden. Installeer bij Python-controle `mypy==2.4.1` apart naast de runtime-dependencies. De bouw controleert unieke vraag-ID's, doelstellingsdekking en de indeling van de proefexamens. Elke quiz blijft voor zelfstandig oefenen; antwoorden zitten in de browserverdeling en zijn niet beschermd tegen inspectie.

## Architectuur en grenzen

- **React/TypeScript** bezit dashboard, navigatie, thema's en quizformulier. Radios en menu-interacties volgen de Radix-variant van shadcn/ui. De bestaande cursusrouter blijft de eigenaar van opgeslagen voortgang; de overige cursusweergaven worden nog door die router gerenderd.
- **Pure domeinfuncties** bezitten keuzevalidatie, scoring en afgeleide percentages. Ze hebben geen toegang tot DOM, HTTP of SQLite.
- **Synchronisatie** valideert API-responsen, gebruikt dezelfde origin, en start uitsluitend op loopback. Een revision-conflict stopt automatische writes totdat de gebruiker kiest.
- **FastAPI** valideert de transportgrens en geeft de getypeerde voortgangssnapshot door. De kleine `ProgressStore`-interface maakt de opslag onafhankelijk van HTTP; SQLite bewaart de atomaire compare-and-swap.
- **ChatGPT Sites** publiceert alleen `dist/`. De gehoste versie bewaart voortgang per browser en stuurt deze niet naar een Python-API. Voor echte backendopslag gebruik je de lokale versie hierboven.

## Vormgeving van de leerroute

Van [Microsoft Learn](https://learn.microsoft.com/en-us/training/modules/store-manage-containers-azure-container-registry/) komt het idee om stof op te delen in een afgebakende route met een expliciete kennischeck. De Academy zet daarom bij elke les het mental model vóór de techniek en eindigt met een opdracht en toets. Van [Exercism](https://exercism.org/docs/building/tracks/practice-exercises) komt het idee dat hints beschikbaar blijven bij vastlopen, zonder de oplossing op de hoofdroute te zetten. De toetsnavigatie is apart gehouden van de vraag; de [Microsoft exam sandbox](https://go.microsoft.com/fwlink/?linkid=2226877) blijft de bron voor de echte exameninterface.

## Workbench in het dashboard

De Workbench-tab toont de zes lokale oefenbriefs, inclusief voorspelling, acceptatiecriteria en links naar lessen en oefenvragen. Studienotities delen dezelfde opslag als je Academy-voortgang. De opdrachten in `../docs/exercises/` blijven de bron; de embed bevat leesbare snapshots.
