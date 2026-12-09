from app.ingestion.telegram import channel_url, normalize_channel, parse_telegram_channel_html


def test_normalize_channel_accepts_username_and_urls():
    assert normalize_channel("@S_EC_r") == "S_EC_r"
    assert normalize_channel("https://t.me/S_EC_r") == "S_EC_r"
    assert normalize_channel("https://t.me/s/S_EC_r") == "S_EC_r"
    assert normalize_channel("t.me/s/S_EC_r/") == "S_EC_r"
    assert channel_url("@S_EC_r") == "https://t.me/s/S_EC_r"


def test_parse_telegram_channel_html_extracts_posts():
    html = """
    <html><body>
      <div class="tgme_widget_message_wrap">
        <div class="tgme_widget_message" data-post="mychan/10">
          <div class="tgme_widget_message_owner_name">My Chan</div>
          <div class="tgme_widget_message_text">عنوان الخبر<br/>تفاصيل إضافية</div>
          <a class="tgme_widget_message_date" href="https://t.me/mychan/10"><time datetime="2026-05-13T10:00:00+00:00"></time></a>
          <a class="tgme_widget_message_photo_wrap" style="background-image:url('https://cdn.example/img.jpg')"></a>
        </div>
      </div>
      <div class="tgme_widget_message_wrap">
        <div class="tgme_widget_message" data-post="mychan/11">
          <div class="tgme_widget_message_owner_name">My Chan</div>
          <div class="tgme_widget_message_text">خبر أحدث</div>
          <a class="tgme_widget_message_date" href="https://t.me/mychan/11"><time datetime="2026-05-13T11:00:00+00:00"></time></a>
        </div>
      </div>
    </body></html>
    """
    items = parse_telegram_channel_html(html, "https://t.me/s/mychan")
    assert len(items) == 2
    # newest first
    assert items[0].url == "https://t.me/mychan/11"
    assert items[0].title == "خبر أحدث"
    assert items[1].url == "https://t.me/mychan/10"
    assert "تفاصيل إضافية" in (items[1].summary or "")
    assert items[1].image_url == "https://cdn.example/img.jpg"
    assert items[1].published_at is not None
