package com.siare.core.domain.activity;
import java.time.Instant;
import java.util.UUID;
public record SavedActivity(UUID activityId,UUID subjectId,UUID documentId,String topic,Instant createdAt,String status,Activity content,String displayTitle) {
    public SavedActivity(UUID activityId,UUID subjectId,UUID documentId,String topic,Instant createdAt,String status,Activity content) {
        this(activityId,subjectId,documentId,topic,createdAt,status,content,null);
    }
    public String title() { return displayTitle == null ? topic : displayTitle; }
}
