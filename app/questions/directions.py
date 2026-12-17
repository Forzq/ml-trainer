"""Metadata for the DevOps bank and direction-specific filters."""
from typing import Literal

Direction = Literal["ml", "devops"]
Difficulty = Literal["basic", "intermediate", "advanced"]

DEVOPS_TOPICS = [
    {"id": "devops_linux", "name": "Основы DevOps и Linux", "description": "Сервисы, права, диски и автоматизация", "symbol": "›_"},
    {"id": "devops_network", "name": "Сети и облака", "description": "DNS, HTTP, маршруты и облачная инфраструктура", "symbol": "◉"},
    {"id": "devops_delivery", "name": "Git и CI/CD", "description": "Сборка, проверка и безопасная выкладка", "symbol": "⇢"},
    {"id": "devops_containers", "name": "Docker и Kubernetes", "description": "Образы, оркестрация и диагностика", "symbol": "▧"},
    {"id": "devops_infrastructure", "name": "Управление инфраструктурой", "description": "Terraform, Ansible, доступ и секреты", "symbol": "⌘"},
    {"id": "devops_reliability", "name": "Наблюдаемость и надёжность", "description": "Метрики, алерты, инциденты и восстановление", "symbol": "∿"},
]
DEVOPS_TOPIC_IDS = frozenset(topic["id"] for topic in DEVOPS_TOPICS)


def direction_for_topic(topic: str) -> Direction:
    return "devops" if topic in DEVOPS_TOPIC_IDS else "ml"
