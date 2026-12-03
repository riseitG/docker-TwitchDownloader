'use strict';
/* Translations for the web UI. Every entry is [English, German].
 *
 * In HTML:  data-i18n="key"        -> textContent
 *           data-i18n-html="key"   -> innerHTML (only for our own strings)
 *           data-i18n-ph="key"     -> placeholder
 *           data-i18n-title="key"  -> title
 * In JS:    t('key', { name: 'x' }) replaces {name}
 */
const STRINGS = {
  // ---------------------------------------------------------------- general
  'lang.switch': ['Language', 'Sprache'],
  'nav.download': ['Download', 'Herunterladen'],
  'nav.chattools': ['Chat tools', 'Chat-Werkzeuge'],
  'nav.manage': ['Manage', 'Verwaltung'],
  'nav.vod': ['VOD', 'VOD'],
  'nav.clip': ['Clip', 'Clip'],
  'nav.chat': ['Chat', 'Chat'],
  'nav.update': ['Chat updater', 'Chat-Updater'],
  'nav.render': ['Chat render', 'Chat-Render'],
  'nav.queue': ['Queue', 'Warteschlange'],
  'nav.files': ['Files', 'Dateien'],
  'nav.users': ['Users', 'Benutzer'],
  'nav.settings': ['Settings', 'Einstellungen'],
  'auth.warning': ['⚠ No login enabled', '⚠ Kein Login aktiv'],
  'auth.warning.title': ['Set WEB_USERNAME and WEB_PASSWORD on the container', 'WEB_USERNAME und WEB_PASSWORD im Container setzen'],
  'auth.logout': ['Log out', 'Abmelden'],
  'auth.whoami': ['Logged in as {name}', 'Angemeldet als {name}'],
  'auth.whoami.admin': ['Logged in as {name} (admin)', 'Angemeldet als {name} (Admin)'],
  'common.fetch': ['Get info', 'Info abrufen'],
  'common.quality': ['Quality', 'Qualität'],
  'common.trimStart': ['Trim start', 'Start kürzen'],
  'common.trimEnd': ['Trim end', 'Ende kürzen'],
  'common.threads': ['Threads', 'Threads'],
  'common.limitThread': ['Limit KiB/s per thread', 'Limit KiB/s/Thread'],
  'common.limit': ['Limit KiB/s', 'Limit KiB/s'],
  'common.unlimited': ['-1 = unlimited', '-1 = unbegrenzt'],
  'common.filename': ['File name', 'Dateiname'],
  'common.addQueue': ['Add to queue', 'Zur Warteschlange hinzufügen'],
  'common.addAll': ['Add all to queue', 'Alle zur Warteschlange hinzufügen'],
  'common.single': ['Single', 'Einzeln'],
  'common.bulk': ['Multiple', 'Mehrere'],
  'common.format': ['Format', 'Format'],
  'common.compression': ['Compression', 'Kompression'],
  'common.none': ['None', 'Keine'],
  'common.timestamps': ['Timestamps', 'Zeitstempel'],
  'common.relative': ['Relative', 'Relativ'],
  'common.utcFull': ['UTC (full)', 'UTC (voll)'],
  'common.text': ['Text', 'Text'],
  'common.refresh': ['Refresh', 'Aktualisieren'],
  'common.refreshList': ['Refresh list', 'Liste aktualisieren'],
  'common.upload': ['Upload', 'Hochladen'],
  'common.chatFile': ['Chat file', 'Chat-Datei'],
  'common.download': ['Download', 'Download'],
  'common.delete': ['Delete', 'Löschen'],
  'common.rename': ['Rename', 'Umbenennen'],
  'common.save': ['Save', 'Speichern'],
  'common.added': ['Added to queue', 'Zur Warteschlange hinzugefügt'],
  'common.uploaded': ['Uploaded', 'Hochgeladen'],
  'common.preferredQuality': ['Preferred quality', 'Bevorzugte Qualität'],
  'common.bestPh': ['empty = best, e.g. 1080p60', 'leer = beste, z. B. 1080p60'],
  'common.best': ['empty = best', 'leer = beste'],
  'common.bestAvailable': ['Best available', 'Beste verfügbare'],
  'common.renderDefaults': ['then render chat (default render settings)', 'danach Chat rendern (Standard-Render-Einstellungen)'],
  'common.thenRender': ['then render chat', 'danach Chat rendern'],
  'common.alsoChat': ['Also download chat', 'Chat ebenfalls herunterladen'],
  'common.backend': ['Backend not reachable: {msg}', 'Backend nicht erreichbar: {msg}'],
  'common.invalidTime': ['Invalid time: "{v}" (format h:mm:ss)', 'Ungültige Zeitangabe: "{v}" (Format h:mm:ss)'],
  'common.pickChat': ['Please choose a chat file', 'Bitte eine Chat-Datei wählen'],
  'common.noChatFiles': ['No chat files found – download or upload a chat first', 'Keine Chat-Dateien gefunden – zuerst einen Chat herunterladen oder hochladen'],

  // ---------------------------------------------------------------- info card
  'info.channel': ['Channel', 'Kanal'],
  'info.date': ['Date', 'Datum'],
  'info.length': ['Length', 'Länge'],
  'info.game': ['Category', 'Kategorie'],
  'info.views': ['Views', 'Aufrufe'],
  'info.id': ['ID', 'ID'],
  'quality.audio': ['Audio only (m4a)', 'Nur Audio (m4a)'],
  'quality.source': ['(Source)', '(Source)'],

  // ---------------------------------------------------------------- VOD
  'vod.title': ['Download VOD', 'VOD herunterladen'],
  'vod.urlPh': ['https://www.twitch.tv/videos/123456789 or VOD ID', 'https://www.twitch.tv/videos/123456789 oder VOD-ID'],
  'vod.options': ['Download options', 'Download-Optionen'],
  'vod.trimMode': ['Trim mode', 'Trim-Modus'],
  'vod.exact': ['Exact', 'Exakt'],
  'vod.safe': ['Safe', 'Sicher'],
  'vod.withChat': ['Also download chat (JSON with emotes)', 'Chat ebenfalls herunterladen (JSON mit Emotes)'],
  'vod.bulkTitle': ['Multiple VODs', 'Mehrere VODs'],
  'vod.bulkHint': ['One URL or ID per line. File names are built from the template in the settings.', 'Eine URL oder ID pro Zeile. Dateinamen werden aus der Vorlage in den Einstellungen erzeugt.'],
  'vod.bulkChat': ['Also download chats', 'Chats ebenfalls herunterladen'],
  'vod.bulkRender': ['then render chats', 'danach Chats rendern'],
  'vod.noQualities': ['Could not load qualities (sub-only? Set the OAuth token in the settings). The best available quality will be downloaded.', 'Qualitäten konnten nicht geladen werden (Sub-Only? OAuth in den Einstellungen setzen). Es wird die beste verfügbare geladen.'],
  'bulk.noUrls': ['No URLs entered', 'Keine URLs eingetragen'],
  'bulk.added': ['{n} job(s) added', '{n} Auftrag/Aufträge hinzugefügt'],

  // ---------------------------------------------------------------- Clip
  'clip.title': ['Download clip', 'Clip herunterladen'],
  'clip.urlPh': ['https://clips.twitch.tv/... or clip slug', 'https://clips.twitch.tv/... oder Clip-Slug'],
  'clip.metadata': ['Embed metadata (FFmpeg)', 'Metadaten einbetten (FFmpeg)'],
  'clip.metadataShort': ['Metadata', 'Metadaten'],
  'clip.bulkTitle': ['Multiple clips', 'Mehrere Clips'],
  'clip.bulkHint': ['One URL or slug per line.', 'Eine URL oder ein Slug pro Zeile.'],
  'clip.bulkPh': ['https://clips.twitch.tv/...\nhttps://www.twitch.tv/channel/clip/...', 'https://clips.twitch.tv/...\nhttps://www.twitch.tv/kanal/clip/...'],

  // ---------------------------------------------------------------- Chat download
  'chat.title': ['Download chat', 'Chat herunterladen'],
  'chat.urlPh': ['VOD or clip URL / ID', 'VOD- oder Clip-URL / ID'],
  'chat.options': ['Chat options', 'Chat-Optionen'],
  'chat.jsonRender': ['JSON (for rendering)', 'JSON (zum Rendern)'],
  'chat.embed': ['Embed images', 'Bilder einbetten'],

  // ---------------------------------------------------------------- Chat update
  'update.title': ['Chat updater', 'Chat-Updater'],
  'update.lead': ['Embed missing emotes/badges into a chat JSON, trim it or convert it to HTML/text.', 'Fehlende Emotes/Badges in eine Chat-JSON einbetten, kürzen oder in HTML/Text umwandeln.'],
  'update.embedMissing': ['Embed missing', 'Fehlende einbetten'],
  'update.replace': ['Replace all embeds', 'Alle Einbettungen ersetzen'],

  // ---------------------------------------------------------------- Chat render
  'render.title': ['Chat render', 'Chat-Render'],
  'render.reset': ['Reset', 'Zurücksetzen'],
  'render.saveDefault': ['Save as default', 'Als Standard speichern'],
  'render.chatFile': ['Chat file (JSON)', 'Chat-Datei (JSON)'],
  'render.container': ['Container', 'Container'],
  'render.codec': ['Codec', 'Codec'],
  'render.tab.general': ['General', 'Allgemein'],
  'render.tab.look': ['Font & colours', 'Schrift & Farben'],
  'render.tab.content': ['Content', 'Inhalt'],
  'render.tab.video': ['Video', 'Video'],
  'render.tab.scale': ['Scaling', 'Skalierung'],
  'render.tab.filter': ['Filters', 'Filter'],
  'render.width': ['Width', 'Breite'],
  'render.height': ['Height', 'Höhe'],
  'render.framerate': ['Frame rate', 'Framerate'],
  'render.updateRate': ['Update rate (s)', 'Update-Rate (s)'],
  'render.timestamp': ['Timestamps', 'Zeitstempel'],
  'render.badges': ['Badges', 'Badges'],
  'render.avatars': ['Avatars', 'Avatare'],
  'render.subMessages': ['Sub messages', 'Sub-Nachrichten'],
  'render.altBackgrounds': ['Alternating backgrounds', 'Abwechselnde Hintergründe'],
  'render.readable': ['Readable colours', 'Lesbare Farben'],
  'render.dispersion': ['Dispersion', 'Dispersion'],
  'render.dispersionTitle': ['Tries to restore the real send times', 'Versucht die echten Sendezeiten wiederherzustellen'],
  'render.offline': ['Offline', 'Offline'],
  'render.offlineTitle': ['Use embedded data only', 'Nur eingebettete Daten verwenden'],
  'render.font': ['Font', 'Schriftart'],
  'render.fontSize': ['Font size', 'Schriftgröße'],
  'render.emoji': ['Emoji style', 'Emoji-Stil'],
  'render.msgStyle': ['Message style', 'Nachricht-Stil'],
  'render.userStyle': ['Username style', 'Benutzername-Stil'],
  'render.normal': ['Normal', 'Normal'],
  'render.bold': ['Bold', 'Fett'],
  'render.italic': ['Italic', 'Kursiv'],
  'render.boldItalic': ['Bold italic', 'Fett kursiv'],
  'render.outline': ['Outline', 'Umrandung'],
  'render.outlineSize': ['Thickness', 'Stärke'],
  'render.bg': ['Background', 'Hintergrund'],
  'render.altBg': ['Alt. background', 'Alt. Hintergrund'],
  'render.msgColor': ['Message colour', 'Nachrichtenfarbe'],
  'render.highlight': ['Highlight', 'Hervorhebung'],
  'render.colorsHint': ['Colours as #RRGGBB or #AARRGGBB. Custom fonts: put .ttf/.otf files into <code>/config/fonts</code> and restart the container.', 'Farben als #RRGGBB oder #AARRGGBB. Eigene Schriftarten: .ttf/.otf in <code>/config/fonts</code> ablegen und Container neu starten.'],
  'render.bttv': ['BTTV emotes', 'BTTV-Emotes'],
  'render.ffz': ['FFZ emotes', 'FFZ-Emotes'],
  'render.stv': ['7TV emotes', '7TV-Emotes'],
  'render.unlisted': ['Unlisted 7TV emotes', 'Ungelistete 7TV-Emotes'],
  'render.hideBadges': ['Hide badges', 'Badges ausblenden'],
  'render.badge.noav': ['No audio/video', 'Ohne Audio/Video'],
  'render.badge.other': ['Other', 'Sonstige'],
  'render.mask': ['Generate mask', 'Maske erzeugen'],
  'render.sharpen': ['Sharpen (font size 24+)', 'Schärfen (ab Schriftgröße 24)'],
  'render.skipDrive': ['Do not wait for drive', 'Nicht auf Laufwerk warten'],
  'render.inputArgs': ['FFmpeg input arguments', 'FFmpeg Eingabe-Argumente'],
  'render.outputArgs': ['FFmpeg output arguments', 'FFmpeg Ausgabe-Argumente'],
  'render.defaultPh': ['empty = default', 'leer = Standard'],
  'render.argsHint': ['Placeholders: {fps} {height} {width} {save_path} {max_int} {pix_fmt}. Overwritten when the codec changes.', 'Platzhalter: {fps} {height} {width} {save_path} {max_int} {pix_fmt}. Wird beim Codec-Wechsel überschrieben.'],
  'render.ignoreUsers': ['Ignore users', 'Benutzer ignorieren'],
  'render.banWords': ['Hide messages containing these words', 'Nachrichten mit diesen Wörtern ausblenden'],
  'render.banWordsPh': ['word1, word2', 'wort1, wort2'],
  'render.highlightUsers': ['Highlight users', 'Benutzer hervorheben'],
  'render.filterHint': ['Comma-separated, not case-sensitive.', 'Kommagetrennt, Groß-/Kleinschreibung egal.'],
  'render.go': ['Render', 'Rendern'],
  'render.transparency': ['transparency', 'Transparenz'],
  'render.savedDefault': ['Saved as default for automatic rendering', 'Als Standard für automatisches Rendern gespeichert'],
  'render.confirmReset': ['Reset all render settings to factory defaults?', 'Alle Render-Einstellungen auf Werkseinstellungen zurücksetzen?'],
  'render.added': ['Render job added', 'Render-Auftrag hinzugefügt'],
  'scale.emote': ['Emotes', 'Emotes'],
  'scale.badge': ['Badges', 'Badges'],
  'scale.emoji': ['Emojis', 'Emojis'],
  'scale.avatar': ['Avatars', 'Avatare'],
  'scale.username': ['Usernames', 'Benutzernamen'],
  'scale.vertical': ['Vertical spacing', 'Vertikaler Abstand'],
  'scale.side-padding': ['Side padding', 'Seitenabstand'],
  'scale.section-height': ['Line height', 'Zeilenhöhe'],
  'scale.word-space': ['Word spacing', 'Wortabstand'],
  'scale.emote-space': ['Emote spacing', 'Emote-Abstand'],
  'scale.highlight-stroke': ['Highlight stroke', 'Hervorhebung Strich'],
  'scale.highlight-indent': ['Highlight indent', 'Hervorhebung Einzug'],

  // ---------------------------------------------------------------- Queue
  'queue.title': ['Queue', 'Warteschlange'],
  'queue.all': ['All', 'Alle'],
  'queue.active': ['Active', 'Aktiv'],
  'queue.done': ['Done', 'Fertig'],
  'queue.failed': ['Errors', 'Fehler'],
  'queue.clear': ['Remove finished', 'Erledigte entfernen'],
  'queue.empty': ['No jobs. Add a download using the menu on the left.', 'Keine Aufträge. Füge über das Menü links einen Download hinzu.'],
  'queue.cancel': ['Cancel', 'Abbrechen'],
  'queue.retry': ['Retry', 'Wiederholen'],
  'queue.log': ['Log', 'Log'],
  'queue.removeTitle': ['Remove from list', 'Aus Liste entfernen'],
  'queue.by': ['by {name}', 'von {name}'],
  'queue.requeued': ['Queued again', 'Erneut eingereiht'],
  'queue.noOutput': ['(no output yet)', '(noch keine Ausgabe)'],
  'status.queued': ['Waiting', 'Wartet'],
  'status.running': ['Running', 'Läuft'],
  'status.done': ['Done', 'Fertig'],
  'status.failed': ['Error', 'Fehler'],
  'status.cancelled': ['Cancelled', 'Abgebrochen'],
  'type.videodownload': ['VOD', 'VOD'],
  'type.clipdownload': ['Clip', 'Clip'],
  'type.chatdownload': ['Chat', 'Chat'],
  'type.chatupdate': ['Chat update', 'Chat-Update'],
  'type.chatrender': ['Chat render', 'Chat-Render'],

  // ---------------------------------------------------------------- Files
  'files.title': ['Files', 'Dateien'],
  'files.newFolder': ['+ New folder', '+ Neuer Ordner'],
  'files.hint': ['Unfold folders with ▸. Drag files and folders onto a folder or the path bar to move them.', 'Ordner mit ▸ aufklappen. Dateien und Ordner per Maus auf einen Ordner oder auf die Pfadleiste ziehen, um sie zu verschieben.'],
  'files.name': ['Name', 'Name'],
  'files.size': ['Size', 'Größe'],
  'files.modified': ['Modified', 'Geändert'],
  'files.free': ['{free} free of {total}', '{free} frei von {total}'],
  'files.empty': ['Folder is empty', 'Ordner ist leer'],
  'files.emptyShort': ['empty', 'leer'],
  'files.loading': ['loading …', 'lädt …'],
  'files.fold': ['Collapse', 'Zuklappen'],
  'files.unfold': ['Expand', 'Aufklappen'],
  'files.open': ['Open folder', 'Ordner öffnen'],
  'files.confirmDeleteDir': ['Really delete the folder "{name}" and all its contents?', 'Ordner "{name}" samt Inhalt wirklich löschen?'],
  'files.confirmDeleteFile': ['Really delete the file "{name}"?', 'Datei "{name}" wirklich löschen?'],
  'files.newFolderPrompt': ['Name of the new folder:', 'Name des neuen Ordners:'],
  'files.renamePrompt': ['New name:', 'Neuer Name:'],
  'files.renamed': ['Renamed to "{name}"', 'Umbenannt in „{name}“'],
  'files.moved': ['"{name}" moved to {dest}', '„{name}“ verschoben nach {dest}'],

  // ---------------------------------------------------------------- Users
  'users.title': ['Users', 'Benutzer'],
  'users.myAccount': ['My account', 'Mein Konto'],
  'users.current': ['Current password', 'Aktuelles Passwort'],
  'users.new': ['New password', 'Neues Passwort'],
  'users.repeat': ['Repeat new password', 'Neues Passwort wiederholen'],
  'users.change': ['Change password', 'Passwort ändern'],
  'users.builtinHint': ['This admin account comes from the Unraid template (WEB_USERNAME / WEB_PASSWORD). Its name and password are changed there.', 'Dieses Admin-Konto stammt aus dem Unraid-Template (WEB_USERNAME / WEB_PASSWORD). Name und Passwort werden dort geändert.'],
  'users.create': ['Create new user', 'Neuen Benutzer anlegen'],
  'users.username': ['Username', 'Benutzername'],
  'users.password': ['Password (min. 8 characters)', 'Passwort (mind. 8 Zeichen)'],
  'users.role': ['Role', 'Rolle'],
  'users.roleUser': ['User: downloads, queue, files', 'Benutzer: Downloads, Warteschlange, Dateien'],
  'users.roleAdmin': ['Admin: additionally settings and user management', 'Admin: zusätzlich Einstellungen und Benutzerverwaltung'],
  'users.add': ['Create', 'Anlegen'],
  'users.col.user': ['User', 'Benutzer'],
  'users.col.role': ['Role', 'Rolle'],
  'users.col.status': ['Status', 'Status'],
  'users.col.last': ['Last login', 'Letzter Login'],
  'role.admin': ['Admin', 'Admin'],
  'role.user': ['User', 'Benutzer'],
  'users.me': ['Logged in as <strong>{name}</strong> · {role}', 'Angemeldet als <strong>{name}</strong> · {role}'],
  'users.fromTemplate': ['(Unraid template)', '(Unraid-Template)'],
  'users.you': ['(you)', '(du)'],
  'users.disabled': ['Disabled', 'Deaktiviert'],
  'users.active': ['Active', 'Aktiv'],
  'users.never': ['never', 'noch nie'],
  'users.setPassword': ['Set password', 'Passwort setzen'],
  'users.enable': ['Enable', 'Aktivieren'],
  'users.disable': ['Disable', 'Deaktivieren'],
  'users.pwPrompt': ['New password for {name} (min. 8 characters):', 'Neues Passwort für {name} (mind. 8 Zeichen):'],
  'users.pwChanged': ['Password for {name} changed, old sessions signed out', 'Passwort für {name} geändert, alte Sitzungen abgemeldet'],
  'users.disabledMsg': ['{name} disabled', '{name} deaktiviert'],
  'users.enabledMsg': ['{name} enabled', '{name} aktiviert'],
  'users.confirmDelete': ['Really delete user "{name}"?', 'Benutzer "{name}" wirklich löschen?'],
  'users.deleted': ['{name} deleted', '{name} gelöscht'],
  'users.roleChanged': ['{name} is now {role}', '{name} ist jetzt {role}'],
  'users.created': ['User {name} created', 'Benutzer {name} angelegt'],
  'users.mismatch': ['The new passwords do not match', 'Die neuen Passwörter stimmen nicht überein'],
  'users.ownChanged': ['Password changed. Other sessions were signed out.', 'Passwort geändert. Andere Sitzungen wurden abgemeldet.'],

  // ---------------------------------------------------------------- Settings
  'settings.title': ['Settings', 'Einstellungen'],
  'settings.general': ['General', 'Allgemein'],
  'settings.collision': ['If the file already exists', 'Wenn Datei bereits existiert'],
  'settings.rename': ['Rename', 'Umbenennen'],
  'settings.overwrite': ['Overwrite', 'Überschreiben'],
  'settings.skip': ['Skip', 'Überspringen'],
  'settings.oauth': ['OAuth token (for sub-only VODs)', 'OAuth-Token (für Sub-Only-VODs)'],
  'settings.oauthHint': ['Never share this token. See the original project’s README for how to get it.', 'Den Token niemals weitergeben. Anleitung siehe README des Original-Projekts.'],
  'settings.temp': ['Temp / cache folder (inside the container)', 'Temp-/Cache-Ordner (im Container)'],
  'settings.tempPh': ['empty = automatic', 'leer = automatisch'],
  'settings.tempHint': ['VODs are stored here in full size while downloading. Empty = automatic: <code>/temp</code> if a temp path is mapped in the Unraid template, otherwise <code>/config/temp</code> (AppData). Currently used:', 'Hier liegen VODs während des Downloads in voller Größe. Leer = automatisch: <code>/temp</code>, wenn im Unraid-Template ein Temp-Pfad gemappt ist, sonst <code>/config/temp</code> (AppData). Aktuell verwendet:'],
  'settings.clearCache': ['Clear cache', 'Cache leeren'],
  'settings.cacheCleared': ['Cache cleared ({n} entries)', 'Cache geleert ({n} Einträge)'],
  'settings.folders': ['Subfolders in the download directory', 'Unterordner im Download-Verzeichnis'],
  'settings.f.vods': ['VODs', 'VODs'],
  'settings.f.clips': ['Clips', 'Clips'],
  'settings.f.chats': ['Chats', 'Chats'],
  'settings.f.updated': ['Updated chats', 'Aktualisierte Chats'],
  'settings.f.renders': ['Renders', 'Renders'],
  'settings.templates': ['File name templates', 'Dateinamen-Vorlagen'],
  'settings.templatesHint': ['Placeholders: [title] [id] [channel] [login] [game] [date] [time] [length] [views]', 'Platzhalter: [title] [id] [channel] [login] [game] [date] [time] [length] [views]'],
  'settings.limits': ['Concurrent jobs', 'Gleichzeitige Aufträge'],
  'settings.l.chatdl': ['Chat download', 'Chat-Download'],
  'settings.l.chatupd': ['Chat update', 'Chat-Update'],
  'settings.l.chatrender': ['Chat render', 'Chat-Render'],
  'settings.saved': ['Settings saved', 'Einstellungen gespeichert'],

  // ---------------------------------------------------------------- Login page
  'login.title': ['Log in', 'Anmelden'],
  'login.username': ['Username', 'Benutzername'],
  'login.password': ['Password', 'Passwort'],
  'login.remember': ['Stay logged in (30 days)', 'Angemeldet bleiben (30 Tage)'],
  'login.submit': ['Log in', 'Anmelden'],
  'login.failed': ['Login failed', 'Anmeldung fehlgeschlagen'],
  'login.unreachable': ['Server not reachable', 'Server nicht erreichbar'],
};

/* Messages coming from the server (always English) and their German translation. {x} matches any text. */
const SERVER_MESSAGES = [
  ['Not logged in', 'Nicht angemeldet'],
  ['Admins only', 'Nur für Admins'],
  ['Queued', 'In Warteschlange'],
  ['Starting …', 'Startet …'],
  ['Cancelling …', 'Wird abgebrochen …'],
  ['Cancelled', 'Abgebrochen'],
  ['Done', 'Fertig'],
  ['Interrupted by a container restart', 'Durch Neustart des Containers unterbrochen'],
  ['Failed (exit code {rc})', 'Fehlgeschlagen (Exit-Code {rc})'],
  ['Password must be at least {n} characters long', 'Passwort muss mindestens {n} Zeichen lang sein'],
  ['Username: 2-32 characters, only letters, digits, . _ -', 'Benutzername: 2–32 Zeichen, nur Buchstaben, Ziffern, . _ -'],
  ['Invalid role', 'Ungültige Rolle'],
  ['This name belongs to the admin from the Unraid template', 'Dieser Name gehört dem Admin aus dem Unraid-Template'],
  ['User already exists', 'Benutzer existiert bereits'],
  ['The admin from the Unraid template can only be changed there', 'Der Admin aus dem Unraid-Template wird nur dort geändert'],
  ['User not found', 'Benutzer nicht gefunden'],
  ['The admin from the Unraid template cannot be deleted', 'Der Admin aus dem Unraid-Template kann nicht gelöscht werden'],
  ['The admin password is changed in the Unraid template', 'Das Admin-Passwort wird im Unraid-Template geändert'],
  ['Current password is wrong', 'Aktuelles Passwort ist falsch'],
  ['Too many failed attempts. Please try again in {n} minutes.', 'Zu viele Fehlversuche. Bitte in {n} Minuten erneut versuchen.'],
  ['Too many failed attempts. Access locked for 15 minutes.', 'Zu viele Fehlversuche. Zugang für 15 Minuten gesperrt.'],
  ['Wrong username or password ({n} attempts left).', 'Benutzername oder Passwort falsch ({n} Versuche übrig).'],
  ['Unknown job type', 'Unbekannter Auftragstyp'],
  ['File extension {ext} is not allowed for this type', 'Dateiendung {ext} ist für diesen Typ nicht erlaubt'],
  ['Input file not found', 'Eingabedatei nicht gefunden'],
  ['Input file must be .json or .json.gz', 'Eingabedatei muss .json oder .json.gz sein'],
  ['Invalid number for {name}', 'Ungültige Zahl für {name}'],
  ['Invalid value for {name}', 'Ungültiger Wert für {name}'],
  ['Invalid collision mode', 'Ungültiger Kollisionsmodus'],
  ['Invalid parallel limit', 'Ungültiges Parallel-Limit'],
  ['Temp path must be absolute (or empty for automatic)', 'Temp-Pfad muss absolut sein (oder leer für automatisch)'],
  ['Path is outside the download folder', 'Pfad liegt außerhalb des Download-Ordners'],
  ['First set WEB_USERNAME and WEB_PASSWORD for the admin in the Unraid template', 'Zuerst im Unraid-Template WEB_USERNAME und WEB_PASSWORD für den Admin setzen'],
  ['You cannot demote or disable yourself', 'Du kannst dich nicht selbst herabstufen oder deaktivieren'],
  ['You cannot delete yourself', 'Du kannst dich nicht selbst löschen'],
  ['Twitch request failed: {e}', 'Twitch-Abfrage fehlgeschlagen: {e}'],
  ['Job not found', 'Auftrag nicht gefunden'],
  ['Job cannot be retried', 'Auftrag kann nicht wiederholt werden'],
  ['Folder not found', 'Ordner nicht gefunden'],
  ['File not found', 'Datei nicht gefunden'],
  ['Not found', 'Nicht gefunden'],
  ['The root folder cannot be deleted', 'Der Hauptordner kann nicht gelöscht werden'],
  ['The root folder cannot be moved', 'Der Hauptordner kann nicht verschoben werden'],
  ['The root folder cannot be renamed', 'Der Hauptordner kann nicht umbenannt werden'],
  ['Source not found', 'Quelle nicht gefunden'],
  ['Destination folder not found', 'Zielordner nicht gefunden'],
  ['A folder cannot be moved into itself', 'Ein Ordner kann nicht in sich selbst verschoben werden'],
  ['"{name}" already exists in the destination', 'Im Ziel gibt es bereits „{name}“'],
  ['"{name}" already exists', '„{name}“ existiert bereits'],
  ['In use by a running or queued job', 'Wird gerade von einem laufenden oder wartenden Auftrag verwendet'],
  ['Invalid name (no / or \\ and must not start with .)', 'Ungültiger Name (keine / \\ und nicht mit . beginnen)'],
  ['Invalid folder name', 'Ungültiger Ordnername'],
  ['The cache cannot be cleared while jobs are running', 'Während Aufträge laufen kann der Cache nicht geleert werden'],
  ['Not a valid Twitch VOD or clip URL/ID', 'Keine gültige Twitch-VOD- oder Clip-URL/ID'],
  ['VOD not found (deleted or private?)', 'VOD nicht gefunden (gelöscht oder privat?)'],
  ['Clip not found', 'Clip nicht gefunden'],
];

const LANGS = ['en', 'de'];
let LANG = (() => {
  try {
    const saved = localStorage.getItem('lang');
    if (LANGS.includes(saved)) return saved;
  } catch {}
  return (navigator.language || '').toLowerCase().startsWith('de') ? 'de' : 'en';
})();

function t(key, vars = {}) {
  const entry = STRINGS[key];
  let s = entry ? (entry[LANGS.indexOf(LANG)] ?? entry[0]) : key;
  return s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
}

const _serverPatterns = SERVER_MESSAGES.map(([en, de]) => {
  const names = [];
  const source = en.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\{(\w+)\\\}/g, (_, n) => { names.push(n); return '(.+?)'; });
  return { re: new RegExp(`^${source}$`), names, de };
});

/* Translate a message that came from the server (errors, job status). Unknown texts stay as they are. */
function trServer(msg) {
  if (LANG === 'en' || typeof msg !== 'string') return msg;
  for (const p of _serverPatterns) {
    const m = p.re.exec(msg);
    if (m) return p.de.replace(/\{(\w+)\}/g, (_, n) => m[p.names.indexOf(n) + 1] ?? '');
  }
  return msg;
}

function applyI18n(root = document) {
  root.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  root.querySelectorAll('[data-i18n-html]').forEach((el) => { el.innerHTML = t(el.dataset.i18nHtml); });
  root.querySelectorAll('[data-i18n-ph]').forEach((el) => { el.placeholder = t(el.dataset.i18nPh); });
  root.querySelectorAll('[data-i18n-title]').forEach((el) => { el.title = t(el.dataset.i18nTitle); });
  root.querySelectorAll('[data-lang]').forEach((b) => b.classList.toggle('active', b.dataset.lang === LANG));
  document.documentElement.lang = LANG;
}

function setLang(lang) {
  if (!LANGS.includes(lang)) return;
  LANG = lang;
  try { localStorage.setItem('lang', lang); } catch {}
  applyI18n();
  document.dispatchEvent(new CustomEvent('langchange'));
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-lang]');
  if (b) setLang(b.dataset.lang);
});
