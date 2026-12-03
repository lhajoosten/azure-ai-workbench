# AI-200 Academy: praktijkproject starten

De Academy helpt je kiezen **wat je hierna oefent**. Deze repo is de plek waar
je het Azure AI Document Intelligence Platform **zelf bouwt en verifieert**.
Een juiste quizvraag telt niet als bewijs dat een Azure-configuratie werkt.

## Eerste sessie: W0-01 (20–45 minuten)

1. Voer vanuit de repository-root `python3 scripts/check_academy_materials.py` uit.
   Dit gebruikt alleen de Python-standaardbibliotheek en leest de lokale
   opdrachten. Er worden geen dependencies of cloudresources aangemaakt.
2. Open [W0-01](exercises/WARMUP.md#w0-01). Beantwoord eerst de voorspellingsvraag:
   wat moet liveness melden als de API draait maar PostgreSQL onbereikbaar is?
3. Introduceer zelf het minimale Python-project, de endpoint en één gedragstest.
   Laat de test bewust eenmaal falen, herstel de contractbreuk en controleer
   dat hij slaagt. Stop vóór de database, de worker en Azure.
4. Noteer in [het bestaande leerlogboek](LEARNING_LOG.md) de echte commando's,
   de waarneming en jouw uitleg. Werk de examendekking pas bij als je bewijs
   voor een Azure-doelstelling hebt.

De lokale checker valideert de koppeling tussen de dekkingstabel en de 27
opdrachtkoppen. Een succesvolle check bewijst niets over je voortgang, de
applicatie of de beschikbaarheid van Azure.

## Van Academy naar repo

| Studieweek | Academy-focus | Zelf bouwen en aantonen |
|---|---|---|
| 1 | Containerization | [W0–W3](exercises/WARMUP.md) voor zover nodig; dan [C01–C07](exercises/CONTAINERS.md) voor imagebeheer, deploy, scaling en diagnose. Houd AKS en App Service als afzonderlijke vergelijkingen. |
| 2 | Data en retrieval | [D01–D12](exercises/DATA_SERVICES.md); werk eerst met kleine synthetische documenten en vergelijk per experiment één database-, index- of cachekeuze. |
| 3 | Integratie, security en reliability | [I01–I04](exercises/INTEGRATION.md) en [O01–O04](exercises/OPERATIONS.md); volg één document op basis van events, foutsignalen en traces. Plan na een fout een nieuwe variant. |

Als de Academy korte IDs gebruikt (zoals `C1`), zoek dan in de repo op de variant
met voorloopnul (`C01`). Academy `S1`–`S4` voor security en observability komen
overeen met repo-opdrachten `O01`–`O04`, niet met de S-mijlpalen uit de roadmap.

Gebruik de zwakste onderdelen uit je diagnostische toets om de volgorde
**binnen** een week te kiezen. Rond noodzakelijke prerequisites eerst af. Bij
aantoonbare ervaring mag je de elementaire variant overslaan, maar leg de
zelfstandig uitgevoerde transfertaak of diagnose vast. Deze tabel plant niets
in je agenda.

### Voor het eerst naar Azure

Kopieer [het Azure-labtemplate](AZURE_LAB_TEMPLATE.md) voor precies één
experiment. Leg vooraf regio, beoogde SKU, toegangsmodel, budget, duur en cleanup
vast. Gebruik alleen synthetische documenten; zet geen secrets, echte content
of ruwe traces in git. Een budgetmelding stopt uitgaven niet. Begin lokaal of
op papier als cloudgebruik niet expliciet is afgesproken, en label dan welke
Azure-eigenschap je nog niet hebt geverifieerd.

### Zo vraag je hulp zonder de oefening weg te geven

Vraag eerst om een conceptuele hint, daarna om een richting of officiële
documentatie. Vraag pas daarna om diagnosehulp of een begeleide oplossing.
De concrete implementatie en de verklaring van de uitkomst blijven van jou.
Zie [de mentorafspraken](../AGENTS.md).
