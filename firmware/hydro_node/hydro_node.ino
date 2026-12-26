#include <WiFi.h>
#include <HTTPClient.h>
#include <WiFiClientSecure.h>
#include <time.h>
#include <DHT.h>
#include "settings.h"

DHT sensor(DHT_PIN, DHT_MODEL);
#ifndef LAMP_PIN
#define LAMP_PIN -1
#endif
#ifndef LAMP_ACTIVE_LEVEL
#define LAMP_ACTIVE_LEVEL HIGH
#endif

String lampEndpoint;
unsigned long lastSensor = 0;
unsigned long lastReport = 0;
bool firstSensor = true;

void setup() {
  Serial.begin(115200);
  if (LAMP_PIN >= 0) {
    pinMode(LAMP_PIN, OUTPUT);
    digitalWrite(LAMP_PIN, !LAMP_ACTIVE_LEVEL);
    lampEndpoint = ENDPOINT;
    lampEndpoint.replace("/api/environment", "/api/lamp/report");
  }
  sensor.begin();
  analogReadResolution(12);
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_NAME, WIFI_PASSWORD);
  configTime(0, 0, "pool.ntp.org", "time.google.com");
  delay(3000);
}

String postReading(const String &url, const String &payload) {
  WiFiClient local;
  WiFiClientSecure secure;
  bool useTls = url.startsWith("https://");
  if (useTls) {
    if (!ROOT_CA[0] || time(nullptr) < 1700000000) {
      Serial.println("HTTPS needs a root CA and synchronized clock");
      return "";
    }
    secure.setCACert(ROOT_CA);
  }
  WiFiClient& client = useTls ? static_cast<WiFiClient&>(secure) : local;
  HTTPClient http;
  String response;
  if (http.begin(client, url)) {
    http.setTimeout(5000);
    http.addHeader("Content-Type", "application/json");
    http.addHeader("Authorization", String("Bearer ") + DEVICE_TOKEN);
    int status = http.POST(payload);
    Serial.printf("HTTP %d  %s\n", status, payload.c_str());
    if (status == 200) response = http.getString();
    http.end();
  }
  return response;
}

void reportLamp() {
  bool on = digitalRead(LAMP_PIN) == LAMP_ACTIVE_LEVEL;
  String reply = postReading(lampEndpoint, on ? "{\"on\":true}" : "{\"on\":false}");
  reply.trim();
  reply.replace(" ", "");
  if (reply == "{\"command\":1}" || reply == "{\"command\":0}") {
    bool enable = reply == "{\"command\":1}";
    digitalWrite(LAMP_PIN, enable ? LAMP_ACTIVE_LEVEL : !LAMP_ACTIVE_LEVEL);
    lastReport = millis() - 5000UL;
  }
}

void loop() {
  if (WiFi.status() != WL_CONNECTED) {
    delay(1000);
    return;
  }
  if (LAMP_PIN >= 0 && millis() - lastReport >= 5000UL) {
    lastReport = millis();
    reportLamp();
  }
  if (firstSensor || millis() - lastSensor >= 60000UL) {
    firstSensor = false;
    lastSensor = millis();
    float temperature = sensor.readTemperature();
    float humidity = sensor.readHumidity();
    if (isnan(temperature) || isnan(humidity)) {
      Serial.println("DHT read failed");
      lastSensor -= 55000UL;
    } else {
      char body[128];
      snprintf(body, sizeof(body),
               "{\"temperature\":%.2f,\"humidity\":%.2f,\"light_raw\":%d}",
               temperature, humidity, analogRead(LIGHT_PIN));
      postReading(ENDPOINT, body);
    }
  }
  delay(100);
}
