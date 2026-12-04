import type { Draft } from '@/api/rule-engine/client';

const pump: Draft = {
  "name": "冷却泵工作班次高温分级与指示灯联动",
  "description": "两个产品下的每台泵独立确认高温与恢复。按上报产品选择灯控指令，只下发给本次上报的泵。产品与动作为物模型示例。",
  "definition": {
    "settings": {
      "definitionVersion": 2,
      "scope": {
        "productIds": [
          "pump-color",
          "pump-switch"
        ],
        "deviceIds": [],
        "deviceGroupIds": [],
        "sourceSpacePolicy": "PRODUCTION_ONLY"
      },
      "effectivePeriod": {
        "startsAt": null,
        "endsAt": null,
        "daysOfWeek": [
          1,
          2,
          3,
          4,
          5
        ],
        "dailyWindows": [
          {
            "startMinute": 480,
            "endMinute": 1200
          }
        ],
        "zoneId": "Asia/Shanghai"
      },
      "executionPolicy": {
        "maxEventAgeMs": 120000,
        "cooldownMs": 0,
        "maxHops": 8,
        "maxTargets": 10
      },
      "dependencies": []
    },
    "entryNodeId": "report",
    "nodes": [
      {
        "nodeId": "report",
        "name": "Step 01 · 接收泵温",
        "x": 32,
        "y": 205,
        "config": {
          "kind": "TRIGGER",
          "trigger": {
            "type": "DOMAIN_EVENT",
            "eventTypes": [
              "deviceMessage.propertyReport"
            ],
            "eventIdentifiers": [],
            "propertyNames": [
              "temperature"
            ]
          }
        }
      },
      {
        "nodeId": "temperature",
        "name": "Step 02 · 确认高温或恢复",
        "x": 336,
        "y": 205,
        "config": {
          "kind": "CONDITION",
          "condition": {
            "type": "detection",
            "assertion": {
              "type": "stateful",
              "stateName": "hot",
              "stateType": "DURATION",
              "predicate": {
                "type": "predicate",
                "left": {
                  "type": "field",
                  "source": "sourceEvent",
                  "path": "temperature"
                },
                "operator": "GE",
                "right": {
                  "type": "constant",
                  "value": {
                    "type": "number",
                    "value": 80
                  }
                }
              },
              "durationMs": 60000,
              "requiredCount": 3,
              "maxGapMs": 35000
            },
            "recovery": {
              "type": "stateful",
              "stateName": "cool",
              "stateType": "DURATION",
              "predicate": {
                "type": "predicate",
                "left": {
                  "type": "field",
                  "source": "sourceEvent",
                  "path": "temperature"
                },
                "operator": "LE",
                "right": {
                  "type": "constant",
                  "value": {
                    "type": "number",
                    "value": 72
                  }
                }
              },
              "durationMs": 30000,
              "requiredCount": 2,
              "maxGapMs": 35000
            },
            "channelPath": null,
            "maxAgeMs": 120000
          }
        }
      },
      {
        "nodeId": "severity",
        "name": "Step 03 · 高温确认时是否达到 90°C",
        "x": 656,
        "y": 80,
        "config": {
          "kind": "CONDITION",
          "condition": {
            "type": "predicate",
            "left": {
              "type": "field",
              "source": "sourceEvent",
              "path": "temperature"
            },
            "operator": "GE",
            "right": {
              "type": "constant",
              "value": {
                "type": "number",
                "value": 90
              }
            }
          }
        }
      },
      {
        "nodeId": "critical",
        "name": "Step 04 · 严重高温用红灯",
        "x": 976,
        "y": 16,
        "config": {
          "kind": "TRANSFORM",
          "transform": {
            "type": "mapping",
            "mappings": {
              "indicatorColor": {
                "type": "constant",
                "value": {
                  "type": "text",
                  "value": "RED"
                }
              },
              "lightState": {
                "type": "constant",
                "value": {
                  "type": "number",
                  "value": 1
                }
              }
            }
          }
        }
      },
      {
        "nodeId": "high",
        "name": "Step 05 · 一般高温用黄灯",
        "x": 976,
        "y": 185,
        "config": {
          "kind": "TRANSFORM",
          "transform": {
            "type": "mapping",
            "mappings": {
              "indicatorColor": {
                "type": "constant",
                "value": {
                  "type": "text",
                  "value": "YELLOW"
                }
              },
              "lightState": {
                "type": "constant",
                "value": {
                  "type": "number",
                  "value": 1
                }
              }
            }
          }
        }
      },
      {
        "nodeId": "recovered",
        "name": "Step 06 · 恢复正常用绿灯",
        "x": 976,
        "y": 355,
        "config": {
          "kind": "TRANSFORM",
          "transform": {
            "type": "mapping",
            "mappings": {
              "indicatorColor": {
                "type": "constant",
                "value": {
                  "type": "text",
                  "value": "GREEN"
                }
              },
              "lightState": {
                "type": "constant",
                "value": {
                  "type": "number",
                  "value": 0
                }
              }
            }
          }
        }
      },
      {
        "nodeId": "source-pump",
        "name": "Step 07 · 识别上报产品",
        "x": 1280,
        "y": 185,
        "config": {
          "kind": "CONDITION",
          "condition": {
            "type": "predicate",
            "left": {
              "type": "field",
              "source": "trigger",
              "path": "productId"
            },
            "operator": "EQ",
            "right": {
              "type": "constant",
              "value": {
                "type": "text",
                "value": "pump-color"
              }
            }
          }
        }
      },
      {
        "nodeId": "indicator",
        "name": "Step 08 · A 型泵设置指示灯",
        "x": 1584,
        "y": 96,
        "config": {
          "kind": "ACTION",
          "action": {
            "type": "DEVICE_COMMAND",
            "actionId": "set-indicator",
            "sourceProductId": "pump-color",
            "identifier": "setIndicator",
            "parameters": {
              "color": {
                "type": "field",
                "source": "output",
                "path": "indicatorColor"
              }
            },
            "common": {
              "timeoutMs": 3000,
              "delayMs": 0,
              "expiresAfterMs": 60000,
              "retryPolicy": {
                "maxAttempts": 3,
                "initialBackoffMs": 1000,
                "maxBackoffMs": 4000,
                "retryUncertain": false
              }
            }
          }
        }
      },
      {
        "nodeId": "n_f020c1f0f34d66c2",
        "name": "Step 09 · B 型泵切换告警灯",
        "x": 1584,
        "y": 273,
        "config": {
          "kind": "ACTION",
          "action": {
            "type": "DEVICE_COMMAND",
            "actionId": "n_f020c1f0f34d66c2",
            "sourceProductId": "pump-switch",
            "identifier": "setLight",
            "parameters": {
              "state": {
                "type": "field",
                "source": "output",
                "path": "lightState"
              }
            },
            "common": {
              "timeoutMs": 3000,
              "delayMs": 0,
              "expiresAfterMs": 60000,
              "retryPolicy": {
                "maxAttempts": 1,
                "initialBackoffMs": 1000,
                "maxBackoffMs": 1000,
                "retryUncertain": false
              }
            }
          }
        }
      }
    ],
    "relations": [
      {
        "fromNodeId": "report",
        "fromPort": "NEXT",
        "toNodeId": "temperature"
      },
      {
        "fromNodeId": "temperature",
        "fromPort": "ASSERT",
        "toNodeId": "severity"
      },
      {
        "fromNodeId": "temperature",
        "fromPort": "RESOLVE",
        "toNodeId": "recovered"
      },
      {
        "fromNodeId": "severity",
        "fromPort": "TRUE",
        "toNodeId": "critical"
      },
      {
        "fromNodeId": "severity",
        "fromPort": "FALSE",
        "toNodeId": "high"
      },
      {
        "fromNodeId": "critical",
        "fromPort": "NEXT",
        "toNodeId": "source-pump"
      },
      {
        "fromNodeId": "high",
        "fromPort": "NEXT",
        "toNodeId": "source-pump"
      },
      {
        "fromNodeId": "recovered",
        "fromPort": "NEXT",
        "toNodeId": "source-pump"
      },
      {
        "fromNodeId": "source-pump",
        "fromPort": "TRUE",
        "toNodeId": "indicator"
      },
      {
        "fromNodeId": "source-pump",
        "fromPort": "FALSE",
        "toNodeId": "n_f020c1f0f34d66c2"
      }
    ]
  }
};

export default pump;
