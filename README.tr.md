<div align="center">
  <h1>Sharkord</h1>
  <p><strong>Hafif, kendi sunucunuzda barındırabileceğiniz gerçek zamanlı iletişim platformu</strong></p>

[![Sürüm](https://img.shields.io/github/v/release/Sharkord/sharkord)](https://github.com/Sharkord/sharkord/releases)
[![Lisans](https://img.shields.io/github/license/Sharkord/sharkord)](LICENSE)
[![İndirmeler](https://img.shields.io/github/downloads/Sharkord/sharkord/total)](https://github.com/Sharkord/sharkord/releases)
[![Son Commit](https://img.shields.io/github/last-commit/Sharkord/sharkord)](https://github.com/Sharkord/sharkord/commits)

[Dokümantasyon](https://sharkord.com/docs) •
[Canlı Demo](https://demo.sharkord.com) •
[Masaüstü Uygulaması](https://github.com/Sharkord/sharkord-desktop/releases/latest) •
[Destekçiler](#destekçiler)

[![ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/B0B71U3476)

[English](README.md) • [Türkçe](README.tr.md)

</div>

> [!NOTE]
> Sharkord alfa aşamasındadır. Hatalar, eksik özellikler ve geriye dönük uyumsuz değişiklikler olabilir.

Sharkord, Discord benzeri en önemli özellikleri kendi altyapınıza taşır:
sesli, görüntülü ve ekran paylaşımı, metin kanalları ve doğrudan mesajlar;
gereksiz yükten ve gözetimden uzak. Sunucuyu bağımsız bir ikili dosya olarak ya
da bir Docker kapsayıcısında çalıştırabilirsiniz. Verileriniz ve altyapınız
üzerinde tam kontrole sahipsiniz.

![Sharkord Ekran Görüntüsü](https://i.imgur.com/urO9vKC.png)

## Özellikler

- **Sesli kanallar**: Dahili bir mediasoup SFU üzerinden görüntülü ve ekran
  paylaşımlı sesli kanallar
- **Metin kanalları**: Kategorilere ayrılmış; konu başlıkları, yanıtlar,
  tepkiler, sabitlenmiş mesajlar ve arama özellikli metin kanalları
- **Doğrudan mesajlar**: Üyeler arasında birebir mesajlaşma
- **Roller ve izinler**: Bireysel roller ve kullanıcılar için kanal bazlı
  geçersiz kılmalarla
- **Özel emojiler**, bahsetmeler ve kanal referansları
- **Davetler**: Kullanım limitleri ve otomatik rol atamasıyla
- **Dosya yüklemeleri**: Kullanıcı başına depolama kotaları ve isteğe bağlı
  imzalı URL'lerle
- **Eklentiler**: [eklenti SDK'sı](packages/plugin-sdk) aracılığıyla hem
  sunucuyu hem de istemciyi genişleten eklentiler

## Sunucu çalıştırma

### İkili dosya

Platformunuza uygun ikili dosyayı
[en son sürüm](https://github.com/Sharkord/sharkord/releases/latest)
sayfasından indirin:

| Platform              | Dosya                      |
| --------------------- | -------------------------- |
| Linux x64             | `sharkord-linux-x64`       |
| Linux arm64           | `sharkord-linux-arm64`     |
| macOS (Apple Silicon) | `sharkord-macos-arm64`     |
| macOS (Intel)         | `sharkord-macos-x64`       |
| Windows x64           | `sharkord-windows-x64.exe` |

Örneğin Linux x64 üzerinde:

```bash
curl -L https://github.com/sharkord/sharkord/releases/latest/download/sharkord-linux-x64 -o sharkord
chmod +x sharkord
./sharkord
```

### Docker

İmaj amd64 ve arm64 mimarileri için mevcuttur:

```bash
docker run \
  -p 4991:4991/tcp \
  -p 40000:40000/tcp \
  -p 40000:40000/udp \
  -v ./data:/home/bun/.config/sharkord \
  --name sharkord \
  sharkord/sharkord:latest
```

`4991` portu web istemcisini ve API'yi sunar; `40000` portu (TCP ve UDP) ses
ve görüntüyü taşır.

### İlk çalıştırma

> [!WARNING]
> İlk çalıştırmada Sharkord gizli bir token oluşturur ve bunu konsola yazdırır.
> Bu token hem sahip erişimi veren kimlik bilgisidir hem de sunucunuzun her
> oturumu ve dosya URL'sini imzaladığı anahtardır; dolayısıyla token'ı ele
> geçiren herkes **hem** sahipliği alabilir **hem de** herhangi bir hesabın
> kimliğine bürünebilir. Token'ı günlüklerden, ekran görüntülerinden ve sorun
> bildirimlerinden uzak tutun, güvenli bir yerde saklayın ve kaybetmeyin.

Tarayıcınızda [http://localhost:4991](http://localhost:4991) adresini açın;
sunucu başka bir makinede çalışıyorsa `localhost` yerine sunucunun IP adresini
veya alan adını yazın. Sunucuyu
[masaüstü uygulamasına](https://github.com/Sharkord/sharkord-desktop/releases/latest)
da ekleyebilirsiniz.

Yapılandırma, ters proxy'ler ve sorun giderme hakkında bilgi için
[dokümantasyona](https://sharkord.com/docs) göz atın.

## Katkıda bulunma

Katkılar memnuniyetle karşılanır. Önce
[Katkıda Bulunma Rehberi](CONTRIBUTING.md) belgesini, Sharkord'u yerel olarak
çalıştırmak içinse [Geliştirme](DEVELOPMENT.md) belgesini okuyun.

## Lisans

MIT, ayrıntılar için [LICENSE](LICENSE) dosyasına bakın.

## Teşekkürler

[Bun](https://bun.sh), [tRPC](https://trpc.io), [mediasoup](https://mediasoup.org),
[Drizzle ORM](https://orm.drizzle.team), [React](https://react.dev),
[Radix UI](https://www.radix-ui.com), [shadcn/ui](https://ui.shadcn.com) ve
[Tailwind CSS](https://tailwindcss.com) ile geliştirilmiştir.

## Destekçiler

Sharkord'u [Ko-fi](https://ko-fi.com/B0B71U3476) üzerinden destekleyen herkese
teşekkürler! Aşağıdakiler herkese açık destekçilerdir. Anonim kalmayı seçen
herkese de kocaman bir teşekkür: Burada listelenmiyorsunuz ama desteğiniz en az
diğerleri kadar değerli.

<a href="https://ko-fi.com/B0B71U3476"><img src="https://sharkord.com/supporters.png" alt="Sharkord destekçileri" /></a>

[![ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/B0B71U3476)
