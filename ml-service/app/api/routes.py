from flask import Blueprint, current_app

ml = Blueprint("ml", __name__)


def controller():
    return current_app.extensions["hgu_controller"]


@ml.get("/health")
def health():
    return controller().health()


@ml.get("/overview")
def overview():
    return controller().overview()


@ml.get("/tags")
def tags():
    return controller().tags()


@ml.get("/tags/<tag_id>/statistics")
def tag_statistics(tag_id: str):
    return controller().tag_statistics(tag_id)


@ml.get("/tags/<tag_id>/history")
def tag_history(tag_id: str):
    return controller().tag_history(tag_id)


@ml.get("/anomalies")
def anomalies():
    return controller().anomalies()


@ml.get("/model/status")
def model_status():
    return controller().model_status()


@ml.get("/data-quality")
def data_quality():
    return controller().data_quality()


@ml.post("/train")
def train():
    return controller().train()


@ml.post("/predict")
def predict():
    return controller().predict()
