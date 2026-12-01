# 08-Synapse — eksik ve doğrulama envanteri

Bu kayıt uygulama sırasında güncellenir. Aşağıdaki metin eşleşmeleri tek başına hata kanıtı değildir; test veya demo profilinde bilinçli kullanılan örnekler de bulunabilir.

## İncelenen ürün eksikleri

- [ ] Sunucu state ve Yjs kalıcılığı
- [ ] Gerçek WebSocket framing ve erişim iptali
- [ ] Gerçek AI diagram
- [ ] Gerçek PNG ve PDF dışa aktarma
- [ ] Tarayıcıda offline işbirliği bağlantısı

## Kaynakta incelenecek işaretler

- `apps/web/app/page.tsx:49` — `{offline && <div className="panel error" role="status"><h3>Offline</h3><p>Edits are queued in IndexedDB — they merge when you reconnect. Revoked access will not`
- `apps/web/app/board/[id]/page.tsx:9` — `/* Minimal board editor: Canvas2D + layers + inspector + undo/redo + Yjs sync stub */`
- `services/api/src/crdt.js:4` — `// message 0 = sync: {step:0 state-vector} -> reply {step:1 state-update} then {step:2 update} for queued.`
