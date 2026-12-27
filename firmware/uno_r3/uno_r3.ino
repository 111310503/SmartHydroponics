#include <DHT.h>

const byte DHT_PIN = 2;
const byte LIGHT_PIN = A0;
DHT climate(DHT_PIN, DHT11);
// Active-high buffered drivers only. A1..A4 = D3..6, B1..B4 = D7..10.
byte outputs = 0;
unsigned long lastLink = 0, lastSample = 0;

void setLights(byte mask) {
  outputs = mask;
  for (byte i=0;i<8;i++) digitalWrite(3+i,bitRead(mask,i)?HIGH:LOW);
}
void reportLights() {
  Serial.print(F("LIGHTS,"));
  Serial.println(outputs);
}
void handleLights() {
  static char line[12];
  static byte pos=0;
  while(Serial.available()){
    char c=Serial.read();
    if(c!='\n'){
      if(pos<sizeof(line)-1)line[pos++]=c;
      continue;
    }
    line[pos]=0;
    if(pos==5 && !memcmp(line,"L,",2) && isDigit(line[2]) && isDigit(line[3]) && isDigit(line[4])){
      int value=atoi(line+2);
      if(value<=255){lastLink=millis();setLights(value);reportLights();}
    }
    pos=0;
  }
  if(outputs && millis()-lastLink>25000UL){setLights(0);reportLights();}
}

void setup() {
  for(byte pin=3;pin<=10;pin++){digitalWrite(pin,LOW);pinMode(pin,OUTPUT);}
  Serial.begin(9600);
  climate.begin();
  delay(2200);
  lastSample=millis()-30000UL;
}

void loop() {
  handleLights();
  static unsigned long lastReport=0;
  if(millis()-lastReport>=3000UL){lastReport=millis();reportLights();}
  if(millis()-lastSample<30000UL)return;
  lastSample=millis();
  const float humidity = climate.readHumidity();
  const float temperature = climate.readTemperature();
  if (isnan(humidity) || isnan(temperature)) {
    Serial.println(F("DHT_ERROR"));
  } else {
    long sum = 0;
    for (byte i = 0; i < 16; ++i) {
      sum += analogRead(LIGHT_PIN);
      delay(2);
    }
    Serial.print(F("HYDRO1,"));
    Serial.print(temperature, 1);
    Serial.print(',');
    Serial.print(humidity, 1);
    Serial.print(',');
    Serial.println((sum + 8) / 16);
  }
}
