"""Add the Interface Studio catalog to the four existing settings namespaces."""
import json
from pathlib import Path

keys = ['title', 'description', 'storageWarning', 'theme', 'accent', 'customColor', 'themeAccent', 'contrastHint', 'density', 'comfortable', 'compact', 'animations', 'motionHint', 'reset', 'preview', 'live', 'previewChannel', 'previewMessage', 'previewReply', 'previewSecond', 'previewComposer', 'previewVoice', 'previewAction', 'localOnly']
translations = {
'en': ['Make this space yours', 'Choose a look. Changes apply instantly and are saved on this device.', 'Your browser cannot save settings. Changes work for this session only.', 'Theme', 'Accent color', 'Custom color', 'Use theme accent', 'Bright colors are softened to keep action text readable.', 'Message density', 'Comfortable', 'Compact', 'Interface animations', 'Your system’s reduced-motion preference always takes priority.', 'Reset appearance', 'Live preview', 'Live', 'general', 'A little more you. A little less ordinary.', 'Same conversations, your own atmosphere.', 'Ready when you are.', 'Message #general', 'Voice connected', 'Action', 'Only your interface changes. Profiles and other people’s clients stay untouched.'],
'ru': ['Ваше пространство. Ваш стиль.', 'Выберите оформление. Изменения применяются сразу и сохраняются на этом устройстве.', 'Браузер не может сохранить настройки. Изменения действуют только до закрытия сессии.', 'Тема', 'Акцентный цвет', 'Свой цвет', 'Акцент темы', 'Яркие цвета смягчаются для читаемости текста на кнопках.', 'Плотность сообщений', 'Комфортная', 'Компактная', 'Анимации интерфейса', 'Системная настройка уменьшения движения всегда имеет приоритет.', 'Сбросить оформление', 'Живой предпросмотр', 'В реальном времени', 'общий', 'Больше вашего стиля. Меньше обыденности.', 'Те же разговоры, ваша атмосфера.', 'Готов, когда будете готовы вы.', 'Сообщение в #общий', 'Голос подключён', 'Действие', 'Меняется только ваш интерфейс. Профили и клиенты других людей остаются прежними.'],
'de': ['Dein Raum. Dein Stil.', 'Wähle einen Look. Änderungen gelten sofort und werden auf diesem Gerät gespeichert.', 'Der Browser kann Einstellungen nicht speichern. Änderungen gelten nur für diese Sitzung.', 'Design', 'Akzentfarbe', 'Eigene Farbe', 'Designakzent verwenden', 'Helle Farben werden abgedunkelt, damit Schaltflächentext lesbar bleibt.', 'Nachrichtendichte', 'Komfortabel', 'Kompakt', 'Oberflächenanimationen', 'Die Systemeinstellung für reduzierte Bewegung hat immer Vorrang.', 'Darstellung zurücksetzen', 'Live-Vorschau', 'Live', 'allgemein', 'Ein wenig mehr du. Ein wenig weniger gewöhnlich.', 'Dieselben Gespräche, deine eigene Atmosphäre.', 'Bereit, wenn du es bist.', 'Nachricht an #allgemein', 'Sprachverbindung aktiv', 'Aktion', 'Nur deine Oberfläche ändert sich. Profile und andere Clients bleiben unverändert.'],
'zh': ['你的空间，你的风格', '选择外观。更改会即时生效并保存在此设备上。', '浏览器无法保存设置。更改仅在本次会话中有效。', '主题', '强调色', '自定义颜色', '使用主题强调色', '明亮颜色会适当变暗，以保持按钮文字清晰。', '消息密度', '舒适', '紧凑', '界面动画', '系统的减少动态效果设置始终优先。', '重置外观', '实时预览', '实时', '常规', '更多个人风格，更少平淡。', '同样的对话，属于你的氛围。', '随时准备就绪。', '发送消息到 #常规', '语音已连接', '操作', '仅改变你的界面。个人资料和其他人的客户端不会改变。'],
}
root = Path(__file__).resolve().parents[1]
for language, values in translations.items():
    assert len(keys) == len(values)
    path = root / 'packages/web/src/locales' / language / 'settings.json'
    content = path.read_text()
    if '"studio":' not in content:
        block = json.dumps(dict(zip(keys, values)), ensure_ascii=False, indent=2)
        block = '\n'.join('  ' + line for line in block.splitlines())
        path.write_text(content.replace('{\n', '{\n  "studio": ' + block.lstrip() + ',\n', 1))
