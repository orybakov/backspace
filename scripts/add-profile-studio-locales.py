"""Insert bounded Profile Studio catalog entries without reformatting old catalogs."""
import json
from pathlib import Path

root = Path(__file__).resolve().parents[1] / 'packages/web/src/locales'
ids = ['default', 'aurora', 'sunset', 'ocean', 'midnight', 'none', 'halo', 'orbit', 'double', 'dash', 'serif', 'mono', 'gradient', 'pill', 'accent', 'stars', 'grid', 'rings']
data = {
    'en': (
        ['Profile Studio', 'Build your personal card. Changes stay in preview until you save.', 'Reset styling', 'Live preview', 'Live', 'This is how others see your profile after saving. Uploaded images stay intact when styling is reset.'],
        ['Background', 'Avatar frame', 'Name style', 'Status style', 'Decoration'],
        ['Original', 'Aurora', 'Sunset', 'Ocean', 'Midnight', 'None', 'Halo', 'Orbit', 'Double', 'Dashed', 'Serif', 'Mono', 'Gradient', 'Pill', 'Accent', 'Stars', 'Grid', 'Rings'],
        'This profile style is not supported. Choose an available preset.'),
    'ru': (
        ['Мастерская профиля', 'Создайте свою карточку. До сохранения изменения видны только в предпросмотре.', 'Сбросить оформление', 'Предпросмотр', 'Вживую', 'Так другие увидят ваш профиль после сохранения. Сброс оформления не удаляет загруженные изображения.'],
        ['Фон карточки', 'Рамка аватара', 'Стиль имени', 'Стиль статуса', 'Декор'],
        ['Исходный', 'Аврора', 'Закат', 'Океан', 'Полночь', 'Без декора', 'Сияние', 'Орбита', 'Двойная', 'Пунктир', 'С засечками', 'Моно', 'Градиент', 'Капсула', 'Акцент', 'Звёзды', 'Сетка', 'Кольца'],
        'Это оформление профиля не поддерживается. Выберите доступный вариант.'),
    'de': (
        ['Profil-Studio', 'Gestalte deine Karte. Änderungen bleiben bis zum Speichern in der Vorschau.', 'Stil zurücksetzen', 'Live-Vorschau', 'Direkt', 'So sehen andere dein Profil nach dem Speichern. Hochgeladene Bilder bleiben beim Zurücksetzen erhalten.'],
        ['Kartenhintergrund', 'Avatar-Rahmen', 'Namensstil', 'Statusstil', 'Dekoration'],
        ['Standard', 'Polarlicht', 'Sonnenuntergang', 'Ozean', 'Mitternacht', 'Keine', 'Leuchten', 'Umlaufbahn', 'Doppelt', 'Gestrichelt', 'Serifen', 'Monoschrift', 'Verlauf', 'Kapsel', 'Akzent', 'Sterne', 'Raster', 'Ringe'],
        'Dieser Profilstil wird nicht unterstützt. Wähle eine verfügbare Vorlage.'),
    'zh': (
        ['个人资料工坊', '设计你的卡片。保存前，更改仅显示在预览中。', '重置样式', '实时预览', '实时', '保存后，其他人将看到这样的个人资料。重置样式不会删除上传的图片。'],
        ['卡片背景', '头像边框', '名称样式', '状态样式', '装饰'],
        ['原始', '极光', '日落', '海洋', '午夜', '无', '光环', '轨道', '双线', '虚线', '衬线', '等宽', '渐变', '胶囊', '强调', '星星', '网格', '圆环'],
        '不支持此个人资料样式。请选择可用的预设。'),
}
for lang, (copy, groups, options, error) in data.items():
    path = root / lang / 'settings.json'
    text = path.read_text()
    catalog = dict(zip(['title', 'hint', 'reset', 'preview', 'live', 'publicHint'], copy))
    catalog['groups'] = dict(zip(['background', 'frame', 'name', 'status', 'decoration'], groups))
    catalog['options'] = dict(zip(ids, options))
    if '"profileStudio":' not in text:
        block = json.dumps({'profileStudio': catalog}, ensure_ascii=False, indent=2)[2:-2]
        path.write_text('{\n' + block + ',\n' + text[2:])
    path = root / lang / 'errors.json'
    text = path.read_text()
    if '"profile_style_invalid":' not in text:
        path.write_text('{\n  "profile_style_invalid": ' + json.dumps(error, ensure_ascii=False) + ',\n' + text[2:])
