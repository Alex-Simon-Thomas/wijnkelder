# Wijnkelder

Een gedeelde wijnkelder op je telefoon. Jij en je partner zien dezelfde wijnlijst op je eigen telefoon, houden de voorraad bij, geven elke wijn een score en krijgen wijnadvies bij een gerecht. Gratis en open source.

**Openen:** https://alex-simon-thomas.github.io/wijnkelder/

> Dit is een vroege versie. Je kunt een kelder maken en met je partner delen, wijnen toevoegen (met de hand, of aangevuld door Gemini), flessen openen, scores geven en je kelder doorzoeken, ook zonder verbinding. Wijnadvies bij een gerecht komt in een volgende update.

## Installeren op je telefoon

Het is een web-app: geen app store nodig, en na installatie opent hij ook zonder verbinding.

- **iPhone (Safari):** tik op Deel en dan op **Zet op beginscherm**.
- **Android (Chrome):** tik op het ⋮-menu en dan op **App installeren** (of **Toevoegen aan startscherm**).

## Je gegevens

Elk huishouden bewaart zijn kelder in een Google Sheet in de eigen Google Drive. De app heeft geen eigen server en bewaart je wijnen nergens anders. De Gemini-sleutel voor wijnadvies staat ook alleen in die sheet. Zie [privacy](https://alex-simon-thomas.github.io/wijnkelder/privacy.html) en [voorwaarden](https://alex-simon-thomas.github.io/wijnkelder/voorwaarden.html).

## Ontwikkelen

Gewoon HTML, CSS en JavaScript, zonder build-stap en zonder afhankelijkheden. Serveer de map met een willekeurige statische server, bijvoorbeeld:

```sh
python -m http.server 8000
```

Inloggen met Google werkt alleen op `http://localhost:8000` en op de GitHub Pages-site: dat zijn de adressen die bij de OAuth-client zijn geregistreerd.

Draai de tests met Node 22 of nieuwer:

```sh
node --test "tests/*.test.js"
```

Zet de hooks één keer per clone aan (pre-commit draait de tests):

```sh
git config core.hooksPath .githooks
```

Voeg elk bestand dat de app nodig heeft toe aan `files.js`, zodat het offline werkt. Een test controleert dit. Verhoog `VERSION` in `sw.js` bij elke release.

## Licentie

MIT, zie [LICENSE](LICENSE).
