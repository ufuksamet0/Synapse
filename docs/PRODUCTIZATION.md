# Ürün durumu

Yjs WebSocket, IndexedDB offline cache, Tiptap belge, düzenlenebilir AI diagramları ve gerçek SVG/PNG/PDF export.

## Mimari

Express + Yjs atomik snapshot, Next.js/React/Tiptap. HTTP ve WS izinleri aynı workspace üyeliklerini kullanır.

## Kabul senaryosu

İki oturumla aynı board/belgeyi açın; birini offline düzenleyip yeniden bağlayın, versiyon ve export karşılaştırın.

## Açık doğrulamalar

İki oturumda board/belge ve mobil görünüm doğrulandı. Docker kurulum/proxy/restart/yedek/ayrı restore doğrulandı. Son offline cold-open ve revocation tarayıcı senaryosu devam ediyor.

CI tanımı `.github/workflows/verify.yml` içindedir; tanım eklenmesi başarılı CI çalışması anlamına gelmez.
